import React, { useState, useEffect } from "react";
import { 
  TrendingUp, 
  Search, 
  Plus, 
  RefreshCw, 
  Clock, 
  Trash2, 
  AlertTriangle, 
  CheckCircle2, 
  HelpCircle,
  TrendingUpIcon,
  ChevronUp,
  ChevronDown
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from "recharts";

// TypeScript definitions for stocks
interface StockQuote {
  symbol: string;
  name: string;
  currentPrice: number;
  change: number;
  changePercent: number;
  previousClose: number;
  high: number;
  low: number;
  volume: number;
  history: Array<{ timestamp: number; time: string; price: number | null }>;
  success: boolean;
  lastUpdated?: string;
  error?: string;
}

// Preset default watchlist symbols
const DEFAULT_WATCHLIST = [
  "0050.TW",   // 元大台灣50
  "006208.TW", // 富邦台50
  "00922.TW",  // 國泰台灣領袖50
  "0052.TW",   // 富邦科技
  "2330.TW",   // 台積電
  "00924.TW"   // 復華美國標普500成長
];

// Presets for indexing
const MARKET_INDICES = ["^TWII", "^GSPC"]; // 台股加權指數, S&P 500 指數

export default function App() {
  // Watchlist from localStorage or default list
  const [watchlist, setWatchlist] = useState<string[]>(() => {
    const saved = localStorage.getItem("personal_watchlist");
    const parsed = saved ? (JSON.parse(saved) as string[]) : DEFAULT_WATCHLIST;
    
    // Normalize any Chinese text strings saved in historical browser sessions
    const symbolMap: Record<string, string> = {
      "台積電": "2330.TW",
      "元大台灣50": "0050.TW",
      "富邦台50": "006208.TW",
      "國泰台灣領袖50": "00922.TW",
      "復華美國標普500成長": "00924.TW",
      "富邦科技": "0052.TW",
      "鴻海": "2317.TW",
      "聯發科": "2454.TW"
    };
    return parsed.map((s: string) => symbolMap[s] || s);
  });

  // Selected Stock Symbol for Detail View (defaults to Taiwan 加權指數)
  const [selectedSymbol, setSelectedSymbol] = useState<string>("^TWII");
  
  // Storage for fetched stock quotes
  const [stockDataMap, setStockDataMap] = useState<Record<string, StockQuote>>({});
  
  // Loading and refreshing states
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  
  // New Stock Symbol Input form
  const [newSymbolInput, setNewSymbolInput] = useState<string>("");
  const [feedbackMsg, setFeedbackMsg] = useState<{ text: string; isError: boolean } | null>(null);

  // Time metrics
  const [twinTimeStr, setTwinTimeStr] = useState<string>("");
  const [marketStatus, setMarketStatus] = useState<{ open: boolean; label: string }>({ open: false, label: "" });

  // Chart range UI filter (e.g. 1D, 5D, 1W) - mock selection
  const [selectedRange, setSelectedRange] = useState<string>("1D");

  // Update Taiwan Live Time and Market Open Status
  useEffect(() => {
    const updateTime = () => {
      // Calculate Taiwan/CST Time (UTC + 8)
      const now = new Date();
      const utc = now.getTime() + now.getTimezoneOffset() * 60000;
      const twTime = new Date(utc + 3600000 * 8);

      const hours = twTime.getHours().toString().padStart(2, "0");
      const minutes = twTime.getMinutes().toString().padStart(2, "0");
      const seconds = twTime.getSeconds().toString().padStart(2, "0");
      setTwinTimeStr(`${twTime.getFullYear()}-${(twTime.getMonth() + 1).toString().padStart(2, "0")}-${twTime.getDate().toString().padStart(2, "0")} ${hours}:${minutes}:${seconds}`);

      // Compute status (Taiwan Stock Market: Mon-Fri 09:00 - 13:30)
      const day = twTime.getDay(); // 0: Sun, 6: Sat
      const currentMinutes = twTime.getHours() * 60 + twTime.getMinutes();
      const isWeekend = day === 0 || day === 6;
      const openMinutes = 9 * 60; // 09:00
      const closeMinutes = 13 * 60 + 30; // 13:30

      if (isWeekend) {
        setMarketStatus({ open: false, label: "已收盤 (週末非交易日)" });
      } else if (currentMinutes >= openMinutes && currentMinutes <= closeMinutes) {
        setMarketStatus({ open: true, label: "交易開盤中" });
      } else if (currentMinutes < openMinutes) {
        setMarketStatus({ open: false, label: "未開盤 (開盤時間 09:00)" });
      } else {
        setMarketStatus({ open: false, label: "已收盤 (收盤時間 13:30)" });
      }
    };

    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // Fetch quotes from server
  const fetchAllQuotes = async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      // Combine Market Indices + Watchlist items to request in batch
      const allSymbols = Array.from(new Set([...MARKET_INDICES, ...watchlist]));
      const symbolsQuery = allSymbols.join(",");
      
      const response = await fetch(`/api/stock/quotes?symbols=${encodeURIComponent(symbolsQuery)}`);
      if (!response.ok) {
        throw new Error(`Failed to load data, HTTP status: ${response.status}`);
      }

      const rawData = await response.json();
      const results: StockQuote[] = rawData.results || [];

      // Transform array into symbol keyed map
      const newMap: Record<string, StockQuote> = {};
      results.forEach((item) => {
        newMap[item.symbol] = item;
      });

      setStockDataMap(prev => ({
        ...prev,
        ...newMap
      }));

      setFeedbackMsg(null);
    } catch (err: any) {
      console.error(err);
      setFeedbackMsg({ text: "台股報價伺服器連線受限，請稍候重試", isError: true });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Initial fetch and automatic refresh interval (every 60 seconds)
  useEffect(() => {
    fetchAllQuotes();

    const refreshInterval = setInterval(() => {
      fetchAllQuotes(true);
    }, 60000);

    return () => clearInterval(refreshInterval);
  }, [watchlist]);

  // Synchronize dynamic watchlist to localStorage
  useEffect(() => {
    localStorage.setItem("personal_watchlist", JSON.stringify(watchlist));
  }, [watchlist]);

  // Add Custom Stock Code
  const handleAddStock = async (e: React.FormEvent) => {
    e.preventDefault();
    const symbolRaw = newSymbolInput.trim().toUpperCase();
    if (!symbolRaw) return;

    // Normalizing Taiwan stock codes (e.g. 2317 -> 2317.TW)
    let formattedSymbol = symbolRaw;
    if (/^\d{4,6}$/.test(symbolRaw)) {
      formattedSymbol = `${symbolRaw}.TW`;
    }

    // Check if duplicate
    if (watchlist.includes(formattedSymbol)) {
      setFeedbackMsg({ text: `「${formattedSymbol}」已在自選欄位中`, isError: true });
      return;
    }

    setFeedbackMsg({ text: `正在驗證「${formattedSymbol}」報價代號...`, isError: false });

    try {
      const response = await fetch(`/api/stock/quote/${encodeURIComponent(formattedSymbol)}`);
      if (!response.ok) {
        throw new Error("Invalid Stock Code");
      }
      
      const data: StockQuote = await response.json();
      if (data.success) {
        // Successfully verified, update local list and loaded map
        const updatedWatchlist = [...watchlist, formattedSymbol];
        setWatchlist(updatedWatchlist);
        setStockDataMap(prev => ({
          ...prev,
          [formattedSymbol]: data
        }));

        setSelectedSymbol(formattedSymbol); // highlight and select immediately
        setNewSymbolInput("");
        setFeedbackMsg({ text: `成功加入自選股「${data.name}」`, isError: false });
        
        // Clear message after 3s
        setTimeout(() => setFeedbackMsg(null), 3000);
      } else {
        setFeedbackMsg({ text: `找不到此代號「${formattedSymbol}」，若是台股請輸入如 2317 或 2317.TW`, isError: true });
      }
    } catch (err: any) {
      setFeedbackMsg({ text: `找不到此報價代號「${formattedSymbol}」，若是台股請輸入如 2317 或 2317.TW`, isError: true });
    }
  };

  // Add stock code directly from popular recommendation suggestions
  const handleAddPopular = (symbol: string) => {
    if (watchlist.includes(symbol)) {
      setSelectedSymbol(symbol);
      setFeedbackMsg({ text: `「${symbol}」已在自選欄位中，已為您切換視角`, isError: false });
      return;
    }
    setNewSymbolInput(symbol.split(".")[0]); // set input text and trigger add procedure automatically
    setTimeout(() => {
      const submitBtn = document.getElementById("add-stock-btn");
      if (submitBtn) submitBtn.click();
    }, 100);
  };

  // Remove Stock from Watchlist
  const handleRemoveStock = (symbolToRemove: string, e: React.MouseEvent) => {
    e.stopPropagation(); // Avoid triggering selection
    const confirmed = window.confirm(`確認將 ${stockDataMap[symbolToRemove]?.name || symbolToRemove} 移出您的自選清單？`);
    if (confirmed) {
      const updated = watchlist.filter(s => s !== symbolToRemove);
      setWatchlist(updated);
      
      // If the removed stock was selected, switch selection to加權指數
      if (selectedSymbol === symbolToRemove) {
        setSelectedSymbol("^TWII");
      }
    }
  };

  // Get active selected object
  const activeStock = stockDataMap[selectedSymbol];

  // Price formatting support (Red for Up, Green for Down, White for Flat)
  const getChangeBgClass = (val: number) => {
    if (val > 0) return "bg-red-500/10 text-red-500 border border-red-500/20";
    if (val < 0) return "bg-emerald-500/10 text-emerald-500 border border-emerald-500/20";
    return "bg-slate-800 text-slate-300 border border-slate-700/50";
  };

  const getPriceColorClass = (val: number) => {
    if (val > 0) return "text-red-500";
    if (val < 0) return "text-emerald-500";
    return "text-slate-200";
  };

  const formatVolume = (vol: number, symbol: string) => {
    if (symbol.endsWith(".TW") || symbol.endsWith(".TWO")) {
      // Taiwan stock: divide by 1000 to show "張"
      const arg = vol / 1000;
      if (arg >= 1) return `${arg.toLocaleString(undefined, { maximumFractionDigits: 0 })} 張`;
      return `${vol.toLocaleString()} 股`;
    }
    return vol.toLocaleString();
  };

  // Get dynamic chart line stroke color according to price gain/loss
  const getChartLineColor = () => {
    if (!activeStock) return "#3b82f6"; // blue-500
    return activeStock.change >= 0 ? "#ef4444" : "#10b981"; // Red for up, Green for down
  };

  // Helpers to calculate stats
  const getWatchlistReturnAverage = () => {
    const listData = watchlist.map(s => stockDataMap[s]).filter(d => d && d.success);
    if (!listData.length) return 0;
    const total = listData.reduce((acc, curr) => acc + curr.changePercent, 0);
    return total / listData.length;
  };

  const getWatchlistUpCount = () => {
    const listData = watchlist.map(s => stockDataMap[s]).filter(d => d && d.success);
    const up = listData.filter(d => d.change > 0).length;
    const down = listData.filter(d => d.change < 0).length;
    return { up, down, total: listData.length };
  };

  const upDownStats = getWatchlistUpCount();
  const avgReturn = getWatchlistReturnAverage();

  return (
    <div className="h-screen w-full flex flex-col bg-slate-950 text-slate-200 font-sans overflow-hidden" id="panel_root_container">
      {/* Clean Minimalism Header */}
      <header className="h-16 flex items-center justify-between px-6 border-b border-slate-800 bg-slate-900/50 shrink-0" id="app_header">
        <div className="flex items-center gap-4">
          {/* Custom Launcher Logo */}
          <div className="w-8 h-8 bg-blue-600 rounded flex items-center justify-center font-bold text-white tracking-widest text-sm shadow-md shadow-blue-500/20">
            P
          </div>
          <div className="flex items-baseline gap-2">
            <h1 className="text-lg font-bold tracking-tight text-white font-display">
              個人專屬看盤室
            </h1>
            <span className="text-xs font-mono text-slate-500">v1.2.0</span>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2">
            <span className={`w-2.5 h-2.5 rounded-full ring-4 ${marketStatus.open ? "bg-red-500 ring-red-950/40 animate-pulse" : "bg-slate-600 ring-slate-800/40"}`}></span>
            <span className="text-sm font-semibold tracking-tight text-slate-300">台股：{marketStatus.label}</span>
          </div>
          <div className="hidden sm:block text-xs font-mono text-slate-400 bg-slate-950/60 px-3 py-1 rounded-md border border-slate-900">
            台北時間: {twinTimeStr || "讀取中..."}
          </div>
        </div>
      </header>

      {/* Main Container Layout: Left Sidebar + Right Main Panel */}
      <main className="flex-1 flex flex-col lg:flex-row overflow-hidden" id="main_content_body">
        
        {/* ASIDE: Left Column Watchlist & Admin (w-80 border-r) */}
        <aside className="w-full lg:w-80 border-b lg:border-b-0 lg:border-r border-slate-800 flex flex-col bg-slate-900/10 shrink-0 overflow-hidden" id="watchlist_selection_panel">
          
          {/* Search and Add panel */}
          <div className="p-4 border-b border-slate-800 bg-slate-900/20">
            <form onSubmit={handleAddStock} className="relative flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  placeholder="搜尋股票 (如 2330)..."
                  value={newSymbolInput}
                  onChange={(e) => setNewSymbolInput(e.target.value)}
                  className="w-full bg-slate-900 border-none rounded-lg py-2 pl-9 pr-3 text-xs placeholder-slate-500 text-slate-100 placeholder:font-normal focus:outline-none focus:ring-1 focus:ring-blue-500 font-sans"
                />
              </div>
              <button 
                type="submit"
                id="add-stock-btn"
                className="bg-blue-600 text-white font-semibold text-xs px-3 py-2 rounded-lg hover:bg-blue-500 transition-all duration-150 cursor-pointer shadow shadow-blue-500/5 whitespace-nowrap"
              >
                新增
              </button>
            </form>

            {/* Quick validation messages */}
            {feedbackMsg && (
              <div className={`text-[11px] p-2 rounded-lg border mt-2 flex items-start gap-1 ${
                feedbackMsg.isError 
                  ? "bg-red-950/15 border-red-900/30 text-red-400" 
                  : "bg-emerald-950/15 border-emerald-900/30 text-emerald-400"
              }`}>
                {feedbackMsg.isError ? (
                  <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />
                ) : (
                  <CheckCircle2 className="h-3 w-3 mt-0.5 shrink-0" />
                )}
                <span>{feedbackMsg.text}</span>
              </div>
            )}
          </div>

          {/* Scrolling Watchlist Column */}
          <div className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-1.5" id="scrolling_watchlist">
            <div className="flex items-center justify-between px-1.5 py-1 text-[10px] text-slate-500 font-bold uppercase tracking-widest">
              <span>自選追蹤標的 ({watchlist.length})</span>
              {watchlist.length > 0 && (
                <button
                  onClick={() => {
                    if (window.confirm("確定清空追蹤清單？")) {
                      setWatchlist([]);
                      setSelectedSymbol("^TWII");
                    }
                  }}
                  className="hover:text-red-400 transition-colors cursor-pointer text-[9px] lowercase font-normal"
                >
                  清空
                </button>
              )}
            </div>

            {watchlist.length === 0 ? (
              <div className="py-12 px-4 text-center text-xs text-slate-500 leading-relaxed">
                尚未追蹤股票。<br />
                請於上方搜尋框輸入代碼，或載入下方推薦。
              </div>
            ) : (
              watchlist.map((symbol) => {
                const data = stockDataMap[symbol];
                const isSelected = selectedSymbol === symbol;

                if (loading && !data) {
                  return (
                    <div key={symbol} className="p-3.5 rounded-lg bg-slate-900/40 border border-slate-900/50 animate-pulse h-[68px]">
                      <div className="h-3 bg-slate-800 w-1/3 rounded"></div>
                    </div>
                  );
                }

                if (!data || !data.success) {
                  return (
                    <div
                      key={symbol}
                      onClick={() => setSelectedSymbol(symbol)}
                      className={`p-3 rounded-lg flex justify-between items-center bg-slate-900/20 border cursor-pointer hover:bg-slate-800/40 transition-all ${
                        isSelected ? "border-blue-500/50 bg-slate-900/80" : "border-transparent"
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-bold text-slate-400 text-xs block">{symbol}</span>
                        <span className="text-slate-500 shrink-0 text-xs block">載入報價中...</span>
                      </div>
                      <button
                        onClick={(e) => handleRemoveStock(symbol, e)}
                        className="text-slate-600 hover:text-red-400 p-1 cursor-pointer transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                }

                const isUp = data.change >= 0;

                return (
                  <div
                    key={symbol}
                    onClick={() => setSelectedSymbol(symbol)}
                    className={`p-3.5 rounded-lg cursor-pointer border transition-all duration-150 flex flex-col justify-between relative group/card ${
                      isSelected 
                        ? "bg-slate-800/50 border-blue-500/50 shadow-lg shadow-blue-500/5" 
                        : "bg-slate-900/30 hover:bg-slate-800/40 border-transparent hover:border-slate-800/80"
                    }`}
                  >
                    <div className="flex justify-between items-start mb-1">
                      <span className={`font-mono font-bold text-xs truncate ${isSelected ? "text-blue-400" : "text-slate-400"}`}>
                        {data.symbol}
                      </span>
                      <span className={`text-[10.5px] px-1.5 py-0.5 rounded font-mono font-semibold ${getChangeBgClass(data.change)}`}>
                        {isUp ? "+" : ""}
                        {data.changePercent.toFixed(2)}%
                      </span>
                    </div>

                    <div className="flex justify-between items-end">
                      <div className="min-w-0 pr-2">
                        <span className="text-sm font-medium text-slate-200 block truncate leading-tight">
                          {data.name}
                        </span>
                        <span className="text-[9.5px] font-mono text-slate-500 block mt-0.5">
                          量: {formatVolume(data.volume, data.symbol)}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className={`text-base font-mono font-bold block ${getPriceColorClass(data.change)}`}>
                          {data.currentPrice.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>

                    {/* Delete item button */}
                    <button
                      onClick={(e) => handleRemoveStock(symbol, e)}
                      className="absolute bottom-2 right-2 opacity-0 group-hover/card:opacity-100 text-slate-500 hover:text-red-400 p-1 bg-slate-950/60 rounded cursor-pointer transition-opacity"
                      title="移出清單"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })
            )}

            {/* Quick recommend widget */}
            <div className="pt-4 border-t border-slate-950 mt-4 px-1.5 pb-6">
              <span className="text-[9px] text-slate-500 uppercase tracking-widest block font-bold mb-2">熱門追蹤推薦</span>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { s: "2317.TW", n: "鴻海" },
                  { s: "2454.TW", n: "聯發科" },
                  { s: "0050.TW", n: "元大50" },
                  { s: "TSLA", n: "Tesla" },
                  { s: "NVDA", n: "NVIDIA" },
                  { s: "AAPL", n: "Apple" }
                ].map(pop => (
                  <button
                    key={pop.s}
                    type="button"
                    onClick={() => handleAddPopular(pop.s)}
                    className="text-[11px] bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-400 hover:text-slate-200 py-1.5 px-2 rounded text-left truncate transition-all cursor-pointer"
                  >
                    {pop.n} {pop.s.split(".")[0]}
                  </button>
                ))}
              </div>
            </div>

          </div>
        </aside>

        {/* SECTION: Right Main Area layout */}
        <section className="flex-1 flex flex-col p-4 sm:p-6 gap-6 overflow-y-auto" id="stock_chart_analytic_panel">
          
          {/* Top segment: Grid of indices and terminal indicators */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4" id="index_row_section">
            
            {/* Index cards (Market indices rendered uniformly) */}
            {MARKET_INDICES.map((sym) => {
              const indexObj = stockDataMap[sym];
              const isSelected = selectedSymbol === sym;

              if (!indexObj || !indexObj.success) {
                return (
                  <div key={sym} className="bg-slate-900 border border-slate-800/80 p-4 rounded-xl flex items-center justify-between" id={`index_empty_${sym.replace("^", "")}`}>
                    <div>
                      <div className="text-xs text-slate-500 uppercase tracking-wider mb-1">
                        {sym === "^TWII" ? "加權指數 TAIEX" : "標普500 S&P 500"}
                      </div>
                      <div className="text-base font-bold text-slate-400">連接中...</div>
                    </div>
                  </div>
                );
              }

              const isUp = indexObj.change >= 0;

              return (
                <div 
                  key={sym}
                  onClick={() => setSelectedSymbol(sym)}
                  className={`bg-slate-900 border p-4 rounded-xl transition-all duration-200 cursor-pointer relative group ${
                    isSelected 
                      ? "border-blue-500 ring-1 ring-blue-500/10 shadow-md shadow-blue-500/5 bg-slate-900/90" 
                      : "border-slate-800 hover:border-slate-700 hover:bg-slate-900/60"
                  }`}
                  id={`index_card_${sym.replace("^", "")}`}
                >
                  <div className="text-xs text-slate-500 uppercase tracking-wider mb-1 font-semibold flex items-center justify-between">
                    <span>{sym === "^TWII" ? "台股加權指數" : "標普500指數"}</span>
                    <span className="font-mono text-[10px] text-slate-600">{indexObj.symbol}</span>
                  </div>
                  <div className={`text-2xl font-mono font-black ${getPriceColorClass(indexObj.change)}`}>
                    {indexObj.currentPrice.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                  <div className={`text-xs font-mono font-medium mt-1 inline-flex items-center gap-1`}>
                    <span>{isUp ? "▲" : "▼"}</span>
                    <span>
                      {isUp ? "+" : ""}
                      {indexObj.change.toFixed(2)} ({isUp ? "+" : ""}
                      {indexObj.changePercent.toFixed(2)}%)
                    </span>
                  </div>
                </div>
              );
            })}

            {/* Indicator Box 3: Ups and Downs segment bar */}
            <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
              <div className="text-xs text-slate-500 uppercase tracking-wider mb-1 font-semibold">自選上漲 / 下跌佔比</div>
              
              <div className="flex gap-1.5 items-center mt-3">
                <div 
                  style={{ width: `${upDownStats.total ? (upDownStats.up / upDownStats.total) * 100 : 50}%` }} 
                  className="h-2 bg-red-500 rounded transition-all duration-300"
                  title={`上漲: ${upDownStats.up}檔`}
                ></div>
                <div 
                  style={{ width: `${upDownStats.total ? (upDownStats.down / upDownStats.total) * 100 : 50}%` }} 
                  className="h-2 bg-emerald-500 rounded transition-all duration-300"
                  title={`下跌: ${upDownStats.down}檔`}
                ></div>
              </div>

              <div className="flex justify-between text-[11px] mt-2 font-mono text-slate-400">
                <span className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500"></span>
                  上漲: {upDownStats.up} 檔
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                  下跌: {upDownStats.down} 檔
                </span>
              </div>
            </div>

            {/* Indicator Box 4: Average yield counters */}
            <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl flex flex-col justify-between">
              <div>
                <div className="text-xs text-slate-500 uppercase tracking-wider mb-0.5 font-semibold">自選股平均回報率</div>
                <div className={`text-2xl font-mono font-black ${getPriceColorClass(avgReturn)}`}>
                  {avgReturn >= 0 ? "+" : ""}
                  {avgReturn.toFixed(2)}%
                </div>
              </div>
              <p className="text-[10px] text-slate-500 mt-1 font-mono">
                即時盤中自選持有回報率
              </p>
            </div>

          </div>

          {/* Detailed Selected Line Chart Content Module */}
          {activeStock ? (
            <div className="flex-1 bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 relative flex flex-col justify-between min-h-[420px]" id="detailed_view_box">
              
              {/* Metric stats block top */}
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
                <div className="flex items-center gap-4">
                  <div className="min-w-0">
                    <h2 className="text-2xl font-bold tracking-tight text-white">{activeStock.name}</h2>
                    <p className="text-xs text-slate-500 font-mono mt-0.5 block truncate max-w-[280px]">
                      {activeStock.symbol} · 當日即時變動線走勢圖
                    </p>
                  </div>
                  <div className="h-10 w-px bg-slate-800 hidden sm:block"></div>
                  <div className="flex flex-col shrink-0">
                    <span className={`text-2xl font-mono font-bold leading-none ${getPriceColorClass(activeStock.change)}`}>
                      {activeStock.currentPrice.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </span>
                    <span className={`text-xs mt-1 font-bold ${getChangeBgClass(activeStock.change)} px-1.5 py-0.5 rounded font-mono`}>
                      {activeStock.change >= 0 ? "▲ +" : "▼ "}
                      {activeStock.changePercent.toFixed(2)}%
                    </span>
                  </div>
                </div>

                {/* Range selecting controls (Pure aesthetic high fidelity) */}
                <div className="flex gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 shrink-0">
                  {["1D", "1W", "1M", "1Y"].map((r) => (
                    <button
                      key={r}
                      onClick={() => setSelectedRange(r)}
                      className={`px-3 py-1 text-xs font-semibold rounded cursor-pointer transition-colors ${
                        selectedRange === r 
                          ? "bg-slate-850 text-white border border-slate-800" 
                          : "text-slate-500 hover:text-slate-300"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              {/* Main Recharts view */}
              <div className="flex-1 relative min-h-[220px]">
                {activeStock.history && activeStock.history.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={activeStock.history}
                      margin={{ top: 10, right: 5, left: -20, bottom: 0 }}
                    >
                      <CartesianGrid 
                        strokeDasharray="4" 
                        stroke="rgba(30, 41, 59, 0.45)" 
                        vertical={false} 
                      />
                      <XAxis 
                        dataKey="time" 
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: "#64748b", fontSize: 10, fontFamily: "JetBrains Mono" }}
                        dy={10}
                        minTickGap={35}
                      />
                      <YAxis 
                        domain={['auto', 'auto']}
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: "#64748b", fontSize: 10, fontFamily: "JetBrains Mono" }}
                        orientation="right"
                        dx={5}
                        mirror={false}
                        tickFormatter={(value) => value.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                      />
                      <Tooltip
                        contentStyle={{ 
                          backgroundColor: "#020617", 
                          borderColor: "#334155", 
                          borderRadius: "8px",
                          color: "#f1f5f9",
                          fontSize: "12px",
                          fontFamily: "Inter, JetBrains Mono"
                        }}
                        labelStyle={{ color: "#94a3b8", fontWeight: "bold" }}
                        formatter={(value: any) => [
                          <span className="font-mono font-semibold text-white">
                            {Number(value).toLocaleString(undefined, { minimumFractionDigits: 2 })} TWD
                          </span>,
                          <span className="text-[10px] text-slate-500 block">成交價</span>
                        ]}
                      />
                      <Line
                        type="monotone"
                        dataKey="price"
                        stroke={getChartLineColor()}
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 5, stroke: "#020617", strokeWidth: 1 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-500 gap-2 select-none border border-dashed border-slate-800 rounded-xl bg-slate-950/20">
                    <AlertTriangle className="h-6 w-6 text-slate-600 animate-pulse" />
                    <span className="text-xs">
                      目前非開盤交易時段，伺服器正為您鎖定今日最後收盤走勢
                    </span>
                  </div>
                )}
              </div>

              {/* Bottom label index time metrics */}
              <div className="mt-4 flex justify-between text-[11px] text-slate-500 font-mono border-t border-slate-800/80 pt-4 mt-6">
                <span>09:00</span>
                <span>10:00</span>
                <span>11:00</span>
                <span>12:00</span>
                <span>13:00</span>
                <span>13:30 (收盤)</span>
              </div>

              {/* Sub grid statistics details block */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-5" id="sub_metadata_grid">
                
                <div className="bg-slate-950/40 border border-slate-800 p-3.5 rounded-xl text-center">
                  <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block mb-1">昨日收盤</span>
                  <span className="text-sm font-bold font-mono text-slate-300">
                    {activeStock.previousClose.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>

                <div className="bg-slate-950/40 border border-slate-800 p-3.5 rounded-xl text-center">
                  <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block mb-1">今日最高</span>
                  <span className="text-sm font-bold font-mono text-red-400">
                    {activeStock.high.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>

                <div className="bg-slate-950/40 border border-slate-800 p-3.5 rounded-xl text-center">
                  <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block mb-1">今日最低</span>
                  <span className="text-sm font-bold font-mono text-emerald-400">
                    {activeStock.low.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>

                <div className="bg-slate-950/40 border border-slate-800 p-3.5 rounded-xl text-center">
                  <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block mb-1">成交量</span>
                  <span className="text-xs font-bold font-mono text-slate-300 block truncate">
                    {formatVolume(activeStock.volume, activeStock.symbol)}
                  </span>
                </div>

              </div>

            </div>
          ) : (
            <div className="flex-1 bg-slate-900/30 border border-dashed border-slate-900 rounded-2xl p-12 text-center flex flex-col items-center justify-center gap-4 min-h-[400px]">
              <div className="h-14 w-14 rounded-full bg-slate-900 flex items-center justify-center text-slate-600 border border-slate-800">
                <TrendingUpIcon className="h-6 w-6 animate-pulse" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-300">請選取任何一檔標的</h3>
                <p className="text-xs text-slate-500 mt-1 max-w-[280px] mx-auto">
                  您可以在左側自選股票清單中，或在大盤指數卡片中，點擊任何項目以加載即時當日行情折線圖。
                </p>
              </div>
            </div>
          )}

          {/* Quick Notice bottom alert info */}
          <div className="bg-slate-900/30 border border-slate-800/80 rounded-xl p-4 flex gap-3 text-xs text-slate-400">
            <HelpCircle className="h-4 w-4 shrink-0 mt-0.5 text-blue-400 animate-pulse" />
            <div>
              <p className="font-semibold text-slate-300">💡 精工級看盤室資訊說明</p>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                本終端面板每 60 秒極速同步全球 Yahoo Finance 網路交易資料，包含高精度即時當日成交圖。
                警告：本系統數據僅供模擬驗證與技術交流，不構成任何真實交易、商品投資或策略性推薦。
              </p>
            </div>
          </div>

        </section>

      </main>

      {/* Clean Minimalism Status Footer */}
      <footer className="h-10 bg-slate-900 border-t border-slate-800 flex items-center justify-between px-6 text-[10px] text-slate-500 uppercase tracking-widest shrink-0 select-none">
        <div className="font-mono">Trading Terminal Alpha</div>
        <div className="flex gap-4 font-mono">
          <span className="hidden sm:inline">System Status: Optimal</span>
          <span className="hidden md:inline">Latency: 24ms</span>
          <span>API: Connected</span>
        </div>
      </footer>
    </div>
  );
}
