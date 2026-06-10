import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";

const app = express();
const PORT = 3000;

// Local Taiwan Stock & Index Name Map
const STOCK_NAMES: Record<string, string> = {
  "^TWII": "加權指數",
  "^GSPC": "標普500指數",
  "0050.TW": "元大台灣50",
  "006208.TW": "富邦台50",
  "00922.TW": "國泰台灣領袖50",
  "00924.TW": "復華美國標普500成長",
  "0052.TW": "富邦科技",
  "2330.TW": "台積電",
  "2317.TW": "鴻海",
  "2454.TW": "聯發科",
  "2881.TW": "富邦金",
  "2882.TW": "國泰金",
  "0056.TW": "元大高股息",
  "00878.TW": "國泰永續高股息"
};

// Reverse name to symbol mapping for error resilience (e.g. "台積電" -> "2330.TW")
const REVERSE_STOCK_NAMES: Record<string, string> = {
  "台積電": "2330.TW",
  "元大台灣50": "0050.TW",
  "富邦台50": "006208.TW",
  "國泰台灣領袖50": "00922.TW",
  "復華美國標普500成長": "00924.TW",
  "理財美股500": "00924.TW",
  "富邦科技": "0052.TW",
  "鴻海": "2317.TW",
  "聯發科": "2454.TW",
  "富邦金": "2881.TW",
  "國泰金": "2882.TW",
  "元大高股息": "0056.TW",
  "國泰永續高股息": "00878.TW",
  "加權指數": "^TWII",
  "大盤": "^TWII",
  "標普500": "^GSPC",
  "標普500指數": "^GSPC"
};

// Simple In-memory Cache to prevent frequent API polling
interface CacheEntry {
  timestamp: number;
  data: any;
}
const quoteCache: Record<string, CacheEntry> = {};
const CACHE_TTL = 15000; // 15 seconds

async function fetchStockFromYahoo(symbol: string) {
  let querySymbol = symbol.trim();
  
  // Try resolving from Chinese/Text reverse map
  if (REVERSE_STOCK_NAMES[querySymbol]) {
    querySymbol = REVERSE_STOCK_NAMES[querySymbol];
  } else if (REVERSE_STOCK_NAMES[querySymbol.toUpperCase()]) {
    querySymbol = REVERSE_STOCK_NAMES[querySymbol.toUpperCase()];
  }

  querySymbol = querySymbol.toUpperCase();
  
  // Normalize numeric Taiwan stocks (e.g. 2330 -> 2330.TW)
  if (/^\d{4,6}$/.test(querySymbol)) {
    querySymbol = `${querySymbol}.TW`;
  }

  const cached = quoteCache[querySymbol];
  const now = Date.now();
  if (cached && (now - cached.timestamp < CACHE_TTL)) {
    return cached.data;
  }

  // Request 1-day range with 5-minute interval for deep high-quality chart granularity
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(querySymbol)}?interval=5m&range=1d`;

  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'application/json'
      }
    });

    if (!response.ok) {
      throw new Error(`HTTP status ${response.status}`);
    }

    const json: any = await response.json();
    const result = json?.chart?.result?.[0];

    if (!result) {
      throw new Error('Stock not found or empty response');
    }

    const meta = result.meta;
    const currentPrice = meta.regularMarketPrice;
    
    // Fallbacks for price references
    const previousClose = meta.chartPreviousClose || meta.previousClose || currentPrice;
    const change = currentPrice - previousClose;
    const changePercent = previousClose ? (change / previousClose) * 100 : 0;

    const timestamps = result.timestamp || [];
    const quotes = result.indicators?.quote?.[0]?.close || [];

    // Map timestamps to localized string times
    const history = timestamps.map((ts: number, idx: number) => {
      const dateObj = new Date(ts * 1000);
      return {
        timestamp: ts * 1000,
        time: dateObj.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false }),
        price: quotes[idx] !== null && quotes[idx] !== undefined ? parseFloat(quotes[idx].toFixed(2)) : null
      };
    }).filter((item: any) => item.price !== null);

    const displayName = STOCK_NAMES[querySymbol] || meta.shortName || meta.longName || querySymbol;

    const data = {
      symbol: querySymbol,
      name: displayName,
      currentPrice: parseFloat(currentPrice.toFixed(2)),
      change: parseFloat(change.toFixed(2)),
      changePercent: parseFloat(changePercent.toFixed(2)),
      previousClose: parseFloat(previousClose.toFixed(2)),
      high: meta.regularMarketDayHigh ? parseFloat(meta.regularMarketDayHigh.toFixed(2)) : currentPrice,
      low: meta.regularMarketDayLow ? parseFloat(meta.regularMarketDayLow.toFixed(2)) : currentPrice,
      volume: meta.regularMarketVolume || 0,
      history,
      success: true,
      lastUpdated: new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
    };

    // Store in cache
    quoteCache[querySymbol] = {
      timestamp: now,
      data
    };

    return data;
  } catch (error: any) {
    console.error(`[Server API] Error fetching ${querySymbol}:`, error.message);
    return {
      symbol: querySymbol,
      name: STOCK_NAMES[querySymbol] || querySymbol,
      success: false,
      error: error.message || 'Unable to load real-time market data'
    };
  }
}

// REST endpoints for the client
app.get("/api/stock/quotes", async (req, res) => {
  const symbolsQuery = req.query.symbols as string;
  if (!symbolsQuery) {
    return res.status(400).json({ error: "Missing 'symbols' query parameter" });
  }

  const symbols = symbolsQuery.split(",").map(s => s.trim()).filter(Boolean);
  const results = await Promise.all(symbols.map(s => fetchStockFromYahoo(s)));
  
  res.json({ results });
});

app.get("/api/stock/quote/:symbol", async (req, res) => {
  const symbol = req.params.symbol;
  const result = await fetchStockFromYahoo(symbol);
  if (!result.success) {
    return res.status(404).json(result);
  }
  res.json(result);
});

async function startServer() {
  // Vite integration middleware
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Server] Custom webapp server listening at http://localhost:${PORT}`);
  });
}

startServer();
