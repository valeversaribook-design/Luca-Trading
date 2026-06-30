"use client";

import { useState, useMemo, useRef } from "react";
import Papa from "papaparse";
import "./style.css";

const TZ = "Europe/Rome";

function toNum(v) {
  const s = String(v ?? "").trim().replace(/\s/g, "");
  if (s.includes(",") && s.includes(".")) return Number(s.replace(/\./g, "").replace(",", "."));
  if (s.includes(",")) return Number(s.replace(",", "."));
  return Number(s);
}

function findHeader(row, names) {
  const map = {};
  Object.keys(row).forEach(k => map[k.toLowerCase().trim().replace("\ufeff", "")] = k);
  for (const name of names) if (map[name]) return map[name];
  return null;
}

function parseDate(v) {
  const raw = String(v ?? "").trim();
  if (!raw) return null;
  if (/^\d{10}$/.test(raw)) return new Date(Number(raw) * 1000);
  if (/^\d{13}$/.test(raw)) return new Date(Number(raw));
  let d = new Date(raw.replace(" ", "T"));
  if (!Number.isNaN(d.getTime())) return d;
  const m = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (m) {
    d = new Date(`${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:${m[6] || "00"}`);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

function itDate(d, seconds = true) {
  if (!d) return "-";
  const p = new Intl.DateTimeFormat("it-IT", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: seconds ? "2-digit" : undefined, hour12: false
  }).formatToParts(d).reduce((a, x) => { a[x.type] = x.value; return a; }, {});
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}${seconds ? ":" + p.second : ""}`;
}

function reportDate(d) {
  const s = itDate(d, true);
  const [date, tm] = s.split(" ");
  const [dd, mm, yy] = date.split("/");
  return `${yy}.${mm}.${dd} ${tm}`;
}

function money(v) {
  return Number(v || 0).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\./g, " ");
}

function pnl(side, entry, exit, lot, pointValue) {
  return side === "buy" ? (exit - entry) * lot * pointValue : (entry - exit) * lot * pointValue;
}

function candleMenu(c) {
  return `${itDate(c.time, false)} | O ${c.open.toFixed(2)} H ${c.high.toFixed(2)} L ${c.low.toFixed(2)} C ${c.close.toFixed(2)}`;
}

function roundRect(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  if (fill) ctx.fill();
  if (stroke) ctx.stroke();
}

function Chart({ candles, trades, selected, preview, onPick, onPreview }) {
  const ref = useRef(null);
  const visible = candles.slice(-360);
  if (!visible.length) return <div className="empty-chart">Carica un CSV TradingView/OANDA per vedere il grafico con anteprima.</div>;

  const W = 1200, H = 520, L = 54, R = 20, T = 24, B = 38;
  const min = Math.min(...visible.map(c => c.low));
  const max = Math.max(...visible.map(c => c.high));
  const range = max - min || 1;
  const step = (W - L - R) / visible.length;
  const y = v => T + (max - v) / range * (H - T - B);

  function candleFromEvent(e) {
    const rect = ref.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (W / rect.width);
    const idx = Math.max(0, Math.min(visible.length - 1, Math.floor((x - L) / step)));
    return visible[idx];
  }

  function click(e) { onPick(candleFromEvent(e)); }
  function move(e) { onPreview(candleFromEvent(e)); }
  function leave() { onPreview(null); }

  const mark = preview || selected;

  return (
    <svg className="chart" ref={ref} viewBox={`0 0 ${W} ${H}`} onClick={click} onMouseMove={move} onMouseLeave={leave}>
      <rect x="0" y="0" width={W} height={H} rx="16" fill="#08111d" />
      {[0,1,2,3,4].map(i => {
        const yy = T + i * (H - T - B) / 4;
        const val = max - i * range / 4;
        return <g key={i}><line x1={L} x2={W-R} y1={yy} y2={yy} stroke="#1f2f43" /><text x={W-R-2} y={yy-5} fill="#8ea6bf" fontSize="12" textAnchor="end">{val.toFixed(2)}</text></g>;
      })}
      {visible.map((c, i) => {
        const x = L + i * step + step / 2;
        const color = c.close >= c.open ? "#089981" : "#f23645";
        const bodyY = Math.min(y(c.open), y(c.close));
        const bodyH = Math.max(2, Math.abs(y(c.close) - y(c.open)));
        const isSelected = selected && selected.time.getTime() === c.time.getTime();
        const isPreview = preview && preview.time.getTime() === c.time.getTime();
        return <g key={i}>
          {isPreview && <rect x={x - step/2} y={T} width={step} height={H-T-B} fill="rgba(59,130,246,0.12)" />}
          <line x1={x} x2={x} y1={y(c.high)} y2={y(c.low)} stroke={color} strokeWidth="1.2" />
          <rect x={x - Math.max(2, step * .32)} y={bodyY} width={Math.max(3, step * .64)} height={bodyH} fill={color} />
          {isSelected && <circle cx={x} cy={y(c.close)} r="7" fill="#2563eb" stroke="#fff" strokeWidth="2" />}
        </g>;
      })}
      {trades.map((t, i) => {
        const oi = visible.findIndex(c => c.time.toISOString().slice(0,16) === t.openTime.toISOString().slice(0,16));
        const ci = visible.findIndex(c => c.time.toISOString().slice(0,16) === t.closeTime.toISOString().slice(0,16));
        if (oi < 0 || ci < 0) return null;
        const x1 = L + oi * step + step / 2, x2 = L + ci * step + step / 2;
        const y1 = y(t.entry), y2 = y(t.exit);
        const color = t.side === "buy" ? "#3b82f6" : "#ef4444";
        return <g key={i}><line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth="2" /><circle cx={x1} cy={y1} r="6" fill={color} stroke="#fff" /><circle cx={x2} cy={y2} r="6" fill={color} stroke="#fff" /></g>;
      })}
      {mark && (() => {
        const idx = visible.findIndex(c => c.time.getTime() === mark.time.getTime());
        if (idx < 0) return null;
        const x = L + idx * step + step / 2;
        return <g>
          <line x1={x} x2={x} y1={T} y2={H-B} stroke="#60a5fa" strokeDasharray="5 5" />
          <rect x={Math.min(x + 12, W - 290)} y={42} width="270" height="132" rx="10" fill="#0f1c2e" stroke="#315d88" />
          <text x={Math.min(x + 28, W - 274)} y="68" fill="#ffffff" fontSize="14" fontWeight="700">{itDate(mark.time)}</text>
          <text x={Math.min(x + 28, W - 274)} y="94" fill="#cbd5e1" fontSize="13">Open: {mark.open.toFixed(2)}</text>
          <text x={Math.min(x + 28, W - 274)} y="116" fill="#cbd5e1" fontSize="13">High: {mark.high.toFixed(2)}</text>
          <text x={Math.min(x + 28, W - 274)} y="138" fill="#cbd5e1" fontSize="13">Low: {mark.low.toFixed(2)}</text>
          <text x={Math.min(x + 28, W - 274)} y="160" fill="#cbd5e1" fontSize="13">Close: {mark.close.toFixed(2)}</text>
        </g>;
      })()}
      <text x={L} y={H-12} fill="#8ea6bf" fontSize="13">Passa sopra una candela per anteprima · clicca per selezionarla</text>
    </svg>
  );
}

export default function LucaTrading() {
  const [candles, setCandles] = useState([]);
  const [selected, setSelected] = useState(null);
  const [preview, setPreview] = useState(null);
  const [trades, setTrades] = useState([]);
  const [layout, setLayout] = useState("white");
  const [tab, setTab] = useState("Day");
  const [pointValue, setPointValue] = useState(100);
  const [deposit, setDeposit] = useState(0);
  const [credit, setCredit] = useState(0);
  const [withdrawal, setWithdrawal] = useState(0);
  const [side, setSide] = useState("buy");
  const [lot, setLot] = useState(0.08);
  const [entryIndex, setEntryIndex] = useState(0);
  const [exitIndex, setExitIndex] = useState(0);
  const [entryPrice, setEntryPrice] = useState("");
  const [exitPrice, setExitPrice] = useState("");
  const [entrySecond, setEntrySecond] = useState(17);
  const [exitSecond, setExitSecond] = useState(43);

  const totalProfit = useMemo(() => trades.reduce((a, t) => a + t.profit, 0), [trades]);
  const balance = Number(deposit) + Number(credit) - Number(withdrawal) + totalProfit;
  const entry = candles[entryIndex];
  const exit = candles[exitIndex];

  function loadCSV(file) {
    Papa.parse(file, {
      header: true, skipEmptyLines: true,
      complete: res => {
        const rows = res.data.filter(Boolean);
        if (!rows.length) return alert("CSV vuoto");
        const h = {
          time: findHeader(rows[0], ["time","datetime","date","data","timestamp","time utc","time (utc)"]),
          open: findHeader(rows[0], ["open","apertura","otwarcie"]),
          high: findHeader(rows[0], ["high","massimo","max","najwyzszy","najwyższy"]),
          low: findHeader(rows[0], ["low","minimo","min","najnizszy","najniższy"]),
          close: findHeader(rows[0], ["close","chiusura","zamkniecie","zamknięcie"]),
          volume: findHeader(rows[0], ["volume","vol","tick volume"])
        };
        if (!h.time || !h.open || !h.high || !h.low || !h.close) return alert("CSV non valido. Servono time/open/high/low/close o equivalenti TradingView.");
        const parsed = rows.map(r => ({ time: parseDate(r[h.time]), open: toNum(r[h.open]), high: toNum(r[h.high]), low: toNum(r[h.low]), close: toNum(r[h.close]), volume: h.volume ? toNum(r[h.volume]) : 0 }))
          .filter(c => c.time && ![c.open,c.high,c.low,c.close].some(Number.isNaN))
          .sort((a,b) => a.time - b.time);
        setCandles(parsed); setTrades([]); setSelected(null); setPreview(null);
        setEntryIndex(0); setExitIndex(Math.min(1, parsed.length - 1));
        setEntryPrice(parsed[0]?.open.toFixed(2) || "");
        setExitPrice(parsed[1]?.close.toFixed(2) || parsed[0]?.close.toFixed(2) || "");
      }
    });
  }

  function setCandleAsEntry(c) {
    if (!c) return;
    const idx = candles.findIndex(x => x.time.getTime() === c.time.getTime());
    if (idx >= 0) { setEntryIndex(idx); setEntryPrice(candles[idx].open.toFixed(2)); }
  }
  function setCandleAsExit(c) {
    if (!c) return;
    const idx = candles.findIndex(x => x.time.getTime() === c.time.getTime());
    if (idx >= 0) { setExitIndex(idx); setExitPrice(candles[idx].close.toFixed(2)); }
  }

  function addTrade() {
    if (!entry || !exit) return alert("Carica prima un CSV.");
    const ep = Number(entryPrice), xp = Number(exitPrice), l = Number(lot);
    if (Number.isNaN(ep) || ep < entry.low || ep > entry.high) return alert(`Prezzo apertura fuori dalla candela: ${entry.low.toFixed(2)} - ${entry.high.toFixed(2)}`);
    if (Number.isNaN(xp) || xp < exit.low || xp > exit.high) return alert(`Prezzo chiusura fuori dalla candela: ${exit.low.toFixed(2)} - ${exit.high.toFixed(2)}`);
    const ot = new Date(entry.time), ct = new Date(exit.time);
    ot.setSeconds(Number(entrySecond || 0)); ct.setSeconds(Number(exitSecond || 0));
    setTrades([...trades, { side, lot: l, openTime: ot, closeTime: ct, entry: ep, exit: xp, profit: pnl(side, ep, xp, l, Number(pointValue)) }]);
  }

  function screenshot() {
    const canvas = document.createElement("canvas");
    canvas.width = 828; canvas.height = 1792;
    const ctx = canvas.getContext("2d");
    const dark = layout === "dark", compact = layout === "compact";
    ctx.fillStyle = dark ? "#080808" : "#ffffff"; ctx.fillRect(0,0,828,1792);
    const blue="#2391f0", red="#e1323c", main=dark?"#fff":"#151515", muted=dark?"#d0d0d0":"#555", grey=dark?"#b0b0b0":"#707070", line=dark?"#2d2d2d":"#e6e6e6";
    if (dark) {
      ctx.fillStyle="#161616"; ctx.strokeStyle="#464646"; roundRect(ctx,35,35,758,82,42,true,true);
      ["Day","Week","Month","Custom"].forEach((t,i)=>{ const x=35+i*758/4; if(t===tab){ctx.fillStyle="#414141";roundRect(ctx,x+8,43,758/4-16,66,36,true,false)} ctx.fillStyle="#fff"; ctx.font="700 32px Arial"; ctx.fillText(t,x+758/8-ctx.measureText(t).width/2,89);});
    } else {
      ctx.fillStyle="#eee"; ctx.strokeStyle="#ddd"; roundRect(ctx,95,24,618,66,8,true,true);
      ["Day","Week","Month","Custom"].forEach((t,i)=>{ const x=95+i*618/4; if(t===tab){ctx.fillStyle="#fff";roundRect(ctx,x+4,28,618/4-8,58,6,true,false)} ctx.fillStyle="#151515"; ctx.font="700 30px Arial"; ctx.fillText(t,x+618/8-ctx.measureText(t).width/2,67);});
    }
    const top=dark?150:118, rowH=compact?96:(dark?106:116), maxRows=compact?11:(dark?10:9);
    trades.slice(0,maxRows).forEach((t,i)=>{ const y=top+i*rowH; ctx.strokeStyle=line; ctx.beginPath(); ctx.moveTo(0,y+rowH-2); ctx.lineTo(828,y+rowH-2); ctx.stroke(); ctx.font="700 32px Arial"; ctx.fillStyle=main; ctx.fillText("XAUUSD, ",20,y+(dark?34:40)); const bw=ctx.measureText("XAUUSD, ").width; ctx.fillStyle=t.side==="buy"?blue:red; ctx.fillText(`${t.side} ${t.lot.toFixed(2)}`,20+bw,y+(dark?34:40)); ctx.font="28px Arial"; ctx.fillStyle=muted; ctx.fillText(`${t.entry.toFixed(2)} → ${t.exit.toFixed(2)}`,20,y+(dark?78:86)); ctx.font="700 26px Arial"; const dt=reportDate(t.closeTime); ctx.fillText(dt,808-ctx.measureText(dt).width,y+(dark?42:46)); ctx.font="700 32px Arial"; const pp=money(t.profit); ctx.fillStyle=t.profit>=0?blue:red; ctx.fillText(pp,808-ctx.measureText(pp).width,y+(dark?84:92));});
    const sy=1792-315; ctx.strokeStyle=line; ctx.beginPath(); ctx.moveTo(0,sy); ctx.lineTo(828,sy); ctx.stroke();
    [["Profit:",totalProfit],["Credit:",Number(credit)],["Deposit:",Number(deposit)],["Withdrawal:",Number(withdrawal)],["Balance:",balance]].forEach((r,i)=>{ const y=sy+50+i*40; ctx.font="700 32px Arial"; ctx.fillStyle=grey; ctx.fillText(r[0],20,y); const val=money(r[1]); ctx.fillText(val,798-ctx.measureText(val).width,y);});
    const a=document.createElement("a"); a.download="luca_trading_xauusd_report.png"; a.href=canvas.toDataURL("image/png"); a.click();
  }

  const activeCandle = preview || selected;

  return (
    <main className="page">
      <header className="top"><div><h1>🥇 Luca Trading</h1><p>Report Builder XAUUSD — anteprima candela nel grafico, CSV TradingView/OANDA, pronto per Vercel.</p></div><button className="primary" onClick={screenshot}>Genera screenshot</button></header>
      <div className="layout">
        <aside className="side">
          <h2>1. Carica CSV</h2><input type="file" accept=".csv" onChange={e => e.target.files?.[0] && loadCSV(e.target.files[0])}/><p className="hint">TradingView: OANDA:XAUUSD, timeframe 1m, formato ora Timestamp UNIX oppure data standard.</p>
          <h2>Layout report</h2><select value={layout} onChange={e=>setLayout(e.target.value)}><option value="white">Mobile bianco classico</option><option value="compact">Mobile bianco compatto</option><option value="dark">Mobile nero</option></select><select value={tab} onChange={e=>setTab(e.target.value)}><option>Day</option><option>Week</option><option>Month</option><option>Custom</option></select>
          <h2>Valori account</h2><label>Valore punto 1 lotto</label><input type="number" value={pointValue} onChange={e=>setPointValue(e.target.value)}/><label>Deposit</label><input type="number" value={deposit} onChange={e=>setDeposit(e.target.value)}/><label>Credit</label><input type="number" value={credit} onChange={e=>setCredit(e.target.value)}/><label>Withdrawal</label><input type="number" value={withdrawal} onChange={e=>setWithdrawal(e.target.value)}/>
        </aside>
        <section className="content">
          <div className="cards"><div><span>Candele</span><b>{candles.length}</b></div><div><span>Prima</span><b>{candles[0]?itDate(candles[0].time):"-"}</b></div><div><span>Ultima</span><b>{candles.at(-1)?itDate(candles.at(-1).time):"-"}</b></div><div><span>Profitto</span><b className={totalProfit>=0?"pos":"neg"}>{money(totalProfit)}</b></div></div>
          <Chart candles={candles} trades={trades} selected={selected} preview={preview} onPick={setSelected} onPreview={setPreview}/>
          <div className="preview-panel">
            <div>
              <h3>Anteprima candela</h3>
              {activeCandle ? <p><b>{itDate(activeCandle.time)}</b> — O {activeCandle.open.toFixed(2)} · H {activeCandle.high.toFixed(2)} · L {activeCandle.low.toFixed(2)} · C {activeCandle.close.toFixed(2)}</p> : <p>Passa sopra una candela nel grafico.</p>}
            </div>
            <div className="mini-actions">
              <button onClick={()=>setCandleAsEntry(activeCandle)}>Usa come apertura</button>
              <button onClick={()=>setCandleAsExit(activeCandle)}>Usa come chiusura</button>
            </div>
          </div>
          <div className="tradegrid"><div className="box"><h2>Apertura</h2><select value={entryIndex} onChange={e=>{const idx=Number(e.target.value);setEntryIndex(idx);setEntryPrice(candles[idx]?.open.toFixed(2)||"")}}>{candles.map((c,i)=><option key={i} value={i}>{candleMenu(c)}</option>)}</select>{entry&&<p className="hint">Range reale: {entry.low.toFixed(2)} - {entry.high.toFixed(2)}</p>}<label>Prezzo apertura</label><input type="number" step="0.01" value={entryPrice} onChange={e=>setEntryPrice(e.target.value)}/><label>Secondo apertura</label><input type="number" min="0" max="59" value={entrySecond} onChange={e=>setEntrySecond(e.target.value)}/></div><div className="box"><h2>Chiusura</h2><select value={exitIndex} onChange={e=>{const idx=Number(e.target.value);setExitIndex(idx);setExitPrice(candles[idx]?.close.toFixed(2)||"")}}>{candles.map((c,i)=><option key={i} value={i}>{candleMenu(c)}</option>)}</select>{exit&&<p className="hint">Range reale: {exit.low.toFixed(2)} - {exit.high.toFixed(2)}</p>}<label>Prezzo chiusura</label><input type="number" step="0.01" value={exitPrice} onChange={e=>setExitPrice(e.target.value)}/><label>Secondo chiusura</label><input type="number" min="0" max="59" value={exitSecond} onChange={e=>setExitSecond(e.target.value)}/></div></div>
          <div className="bar"><select value={side} onChange={e=>setSide(e.target.value)}><option value="buy">BUY</option><option value="sell">SELL</option></select><input type="number" step="0.01" value={lot} onChange={e=>setLot(e.target.value)}/><button className="primary" onClick={addTrade}>Aggiungi operazione</button></div>
          <table><thead><tr><th>#</th><th>Dir</th><th>Lotto</th><th>Apertura</th><th>Prezzo</th><th>Chiusura</th><th>Prezzo</th><th>P/L</th><th></th></tr></thead><tbody>{trades.map((t,i)=><tr key={i}><td>{i+1}</td><td className={t.side==="buy"?"buy":"sell"}>{t.side.toUpperCase()}</td><td>{t.lot.toFixed(2)}</td><td>{itDate(t.openTime)}</td><td>{t.entry.toFixed(2)}</td><td>{itDate(t.closeTime)}</td><td>{t.exit.toFixed(2)}</td><td className={t.profit>=0?"pos":"neg"}>{money(t.profit)}</td><td><button onClick={()=>setTrades(trades.filter((_,x)=>x!==i))}>×</button></td></tr>)}</tbody></table>
        </section>
      </div>
    </main>
  );
}
