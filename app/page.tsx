"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
} from "recharts";

type SettlementPoint = {
  period: number;
  time: string;
  price: number;
  niv: number;
};

type FuelMixItem = {
  fuel: string;
  mw: number;
  sharePct: number;
  category: "zero-carbon" | "thermal" | "interconnector";
};

type GridPayload = {
  source: string;
  isLive: boolean;
  settlementDate: string;
  currentPrice: number;
  currentPeriod: number;
  totalDemandGw: number;
  windSharePct: number;
  gasSharePct: number;
  prices: SettlementPoint[];
  generation: FuelMixItem[];
};

const BRIEFING_SLIDES = [
  {
    num: "01",
    tag: "Market Design",
    headline: "Why gas still prices Britain's electricity",
    body: "GB wholesale power clears in 30-minute pay-as-clear auctions. Everyone dispatched gets the price of the last megawatt needed to balance the grid. Wind turbines cost almost nothing to run, yet as long as a single gas plant is needed to meet demand, gas sets the price for the whole market.",
  },
  {
    num: "02",
    tag: "Live Elexon Feed",
    headline: "48 settlement periods, updated as they clear",
    body: "This desk pulls live imbalance prices and generation by fuel straight from Elexon BMRS. You can see the exact half-hour windows where surplus wind drives prices negative, and where evening demand forces gas back onto the margin.",
  },
  {
    num: "03",
    tag: "Merit-Order Model",
    headline: "Price out gas, carbon, and wind shocks",
    body: "Move NBP gas, UK ETS carbon, or wind output below to shift the supply stack. The model recalculates the wholesale clearing price and the Clean Spark Spread on the fly.",
  },
];

const REGIME_PRESETS = [
  {
    id: "wind-glut",
    label: "Wind Glut",
    gas: 82,
    carbon: 38,
    wind: 19.5,
    demand: 26.0,
  },
  {
    id: "dunkelflaute",
    label: "Winter Dunkelflaute",
    gas: 118,
    carbon: 48,
    wind: 2.5,
    demand: 39.5,
  },
  {
    id: "gas-shock",
    label: "2022 Gas Shock",
    gas: 210,
    carbon: 75,
    wind: 9.0,
    demand: 34.0,
  },
];

const PRIMARY_SOURCES = [
  {
    title: "Elexon BMRS API Documentation",
    detail: "Live half-hourly system prices and 5-minute fuel outturn endpoints.",
    url: "https://bmrs.elexon.co.uk/api-documentation",
  },
  {
    title: "Elexon Imbalance Pricing Guidance",
    detail: "How Net Imbalance Volume (NIV) and single system prices are calculated.",
    url: "https://www.elexon.co.uk/bsc/imbalance-pricing/",
  },
  {
    title: "NESO Data Portal",
    detail: "National Energy System Operator demand forecasts and carbon intensity feeds.",
    url: "https://www.neso.energy/data-portal",
  },
  {
    title: "DESNZ Electricity Generation Costs",
    detail: "UK government heat-rate and variable O&M benchmarks for CCGT plants.",
    url: "https://www.gov.uk/government/collections/electricity-generation-costs",
  },
  {
    title: "Ofgem Wholesale Market Indicators",
    detail: "Regulatory data on forward clean spark spreads and NBP gas prices.",
    url: "https://www.ofgem.gov.uk/energy-data-and-research/data-portal/wholesale-market-indicators",
  },
];

function KineticWaveCanvas({
  windSharePct,
  currentPrice,
}: {
  windSharePct: number;
  currentPrice: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouseRef = useRef({ x: -1000, y: -1000 });
  const windRef = useRef(windSharePct);
  const priceRef = useRef(currentPrice);

  useEffect(() => {
    windRef.current = windSharePct;
    priceRef.current = currentPrice;
  }, [windSharePct, currentPrice]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrameId: number;
    let width = 0;
    let height = 0;
    let time = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    const onMouseMove = (e: MouseEvent) => {
      mouseRef.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener("mousemove", onMouseMove);

    const render = () => {
      const speed = 0.007 + Math.min(Math.max(windRef.current, 5), 65) * 0.00025;
      time += speed;

      ctx.clearRect(0, 0, width, height);

      const waveCount = 6;
      const ampBase =
        18 + (priceRef.current > 0 ? Math.min(priceRef.current, 140) * 0.16 : 16);

      for (let w = 0; w < waveCount; w++) {
        ctx.beginPath();
        const isAccent = w === 2;
        ctx.strokeStyle = isAccent
          ? "rgba(56, 189, 248, 0.14)"
          : "rgba(148, 163, 184, 0.055)";
        ctx.lineWidth = isAccent ? 1.25 : 1;

        const baseY = height * (0.24 + w * 0.11);

        for (let x = 0; x <= width; x += 24) {
          const dx = x - mouseRef.current.x;
          const dy = baseY - mouseRef.current.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const pull = dist < 220 ? (1 - dist / 220) * 28 : 0;

          const y =
            baseY +
            Math.sin(x * 0.004 + time + w * 0.7) * ampBase +
            Math.cos(x * 0.0018 - time * 0.75) * (ampBase * 0.4) +
            (dy > 0 ? pull : -pull);

          if (x === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      }

      if (mouseRef.current.x > 0 && mouseRef.current.y > 0) {
        const grad = ctx.createRadialGradient(
          mouseRef.current.x,
          mouseRef.current.y,
          0,
          mouseRef.current.x,
          mouseRef.current.y,
          240
        );
        grad.addColorStop(0, "rgba(56, 189, 248, 0.06)");
        grad.addColorStop(1, "rgba(9, 10, 15, 0)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMouseMove);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none z-0"
      aria-hidden="true"
    />
  );
}

function Reveal({
  children,
  delayMs = 0,
}: {
  children: React.ReactNode;
  delayMs?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.08 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{
        transitionDelay: `${delayMs}ms`,
        transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
      }}
      className={`transition-all duration-700 ${
        visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
      }`}
    >
      {children}
    </div>
  );
}

export default function PowerMarketDesk() {
  const [slideIndex, setSlideIndex] = useState<number>(0);
  const [grid, setGrid] = useState<GridPayload | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState<number | null>(null);

  const deskRef = useRef<HTMLElement>(null);

  const [activePreset, setActivePreset] = useState<string>("live");
  const [nbpGasPence, setNbpGasPence] = useState<number>(92);
  const [ukEtsCarbon, setUkEtsCarbon] = useState<number>(40);
  const [ccgtEfficiency, setCcgtEfficiency] = useState<number>(0.5);
  const [simWindGw, setSimWindGw] = useState<number>(11.5);
  const [simDemandGw, setSimDemandGw] = useState<number>(33.0);

  useEffect(() => {
    fetch("/api/grid")
      .then((res) => res.json())
      .then((data: GridPayload) => {
        setGrid(data);
        setSelectedPeriod(data.currentPeriod);
        if (data.totalDemandGw > 0) {
          setSimDemandGw(Number(data.totalDemandGw.toFixed(1)));
          const windItem = data.generation.find((g) =>
            g.fuel.startsWith("Wind")
          );
          if (windItem) {
            setSimWindGw(Number((windItem.mw / 1000).toFixed(1)));
          }
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        setSlideIndex((prev) => Math.min(BRIEFING_SLIDES.length - 1, prev + 1));
      } else if (e.key === "ArrowLeft") {
        setSlideIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const resetToLiveBaseline = () => {
    setActivePreset("live");
    setNbpGasPence(92);
    setUkEtsCarbon(40);
    setCcgtEfficiency(0.5);
    if (grid && grid.totalDemandGw > 0) {
      setSimDemandGw(Number(grid.totalDemandGw.toFixed(1)));
      const windItem = grid.generation.find((g) => g.fuel.startsWith("Wind"));
      if (windItem) {
        setSimWindGw(Number((windItem.mw / 1000).toFixed(1)));
      }
    }
  };

  const applyPreset = (preset: (typeof REGIME_PRESETS)[number]) => {
    setActivePreset(preset.id);
    setNbpGasPence(preset.gas);
    setUkEtsCarbon(preset.carbon);
    setSimWindGw(preset.wind);
    setSimDemandGw(preset.demand);
  };

  const marketStats = useMemo(() => {
    if (!grid || grid.prices.length === 0) {
      return {
        minPoint: null as SettlementPoint | null,
        maxPoint: null as SettlementPoint | null,
        spread: "0.00",
        avgPrice: "0.00",
        marginalSetter: "Gas CCGT",
        regimeNote: "Thermal plants are balancing residual load and setting the price.",
      };
    }

    let minPoint = grid.prices[0];
    let maxPoint = grid.prices[0];
    let sum = 0;

    for (const pt of grid.prices) {
      if (pt.price < minPoint.price) minPoint = pt;
      if (pt.price > maxPoint.price) maxPoint = pt;
      sum += pt.price;
    }

    const avgPrice = sum / grid.prices.length;

    let marginalSetter = "Gas CCGT";
    let regimeNote =
      "Combined-cycle gas is balancing residual load right now, tying power prices to NBP gas and carbon permits.";

    if (grid.currentPrice <= 5) {
      marginalSetter = "Wind Curtailment";
      regimeNote =
        "High wind has swamped local demand or grid cables, pushing clearing prices toward zero or negative.";
    } else if (grid.currentPrice < 48) {
      marginalSetter = "Interconnectors & Hydro";
      regimeNote =
        "Heavy renewable output has pushed domestic gas out of merit. European cables and hydro sit at the margin.";
    } else if (grid.currentPrice > 135) {
      marginalSetter = "Peaking OCGT & Storage";
      regimeNote =
        "Tight evening margins have brought high-cost open-cycle gas peakers and grid batteries onto the margin.";
    }

    return {
      minPoint,
      maxPoint,
      spread: (maxPoint.price - minPoint.price).toFixed(2),
      avgPrice: avgPrice.toFixed(2),
      marginalSetter,
      regimeNote,
    };
  }, [grid]);

  const inspectedPeriod = useMemo(() => {
    if (!grid || grid.prices.length === 0) return null;
    return (
      grid.prices.find((p) => p.period === selectedPeriod) ??
      grid.prices[grid.prices.length - 1]
    );
  }, [grid, selectedPeriod]);

  const meritModel = useMemo(() => {
    const fuelCostPerMwh = ((nbpGasPence / 100) * 34.1214) / ccgtEfficiency;
    const carbonCostPerMwh = ukEtsCarbon * (0.1839 / ccgtEfficiency);
    const variableOm = 2.5;
    const ccgtSrmc = fuelCostPerMwh + carbonCostPerMwh + variableOm;

    const referencePowerPrice = grid?.currentPrice ?? 78.0;
    const cleanSparkSpread = referencePowerPrice - ccgtSrmc;

    const tiers = [
      { label: "Nuclear & Biomass", capacityGw: 6.4, cost: 12 },
      {
        label: "Wind & Solar",
        capacityGw: Math.max(0.5, simWindGw),
        cost: simWindGw > 16 ? -10 : 0,
      },
      { label: "Interconnectors", capacityGw: 3.6, cost: 54 },
      {
        label: "High-Efficiency CCGT",
        capacityGw: 10.5,
        cost: Number(ccgtSrmc.toFixed(2)),
      },
      {
        label: "Older CCGT Fleet",
        capacityGw: 8.5,
        cost: Number((ccgtSrmc * 1.15).toFixed(2)),
      },
      { label: "Peaking OCGT & Storage", capacityGw: 5.5, cost: 168 },
    ];

    let cumGw = 0;
    let simulatedClearingPrice = 168;
    let clearingTechnology = "Peaking OCGT & Storage";
    let foundClearing = false;

    const stackPoints: { gw: number; cost: number; tech: string }[] = [
      { gw: 0, cost: tiers[0].cost, tech: tiers[0].label },
    ];

    for (const tier of tiers) {
      const startGw = cumGw;
      const endGw = Number((cumGw + tier.capacityGw).toFixed(2));
      stackPoints.push({ gw: startGw, cost: tier.cost, tech: tier.label });
      stackPoints.push({ gw: endGw, cost: tier.cost, tech: tier.label });

      if (!foundClearing && simDemandGw <= endGw) {
        simulatedClearingPrice = tier.cost;
        clearingTechnology = tier.label;
        foundClearing = true;
      }
      cumGw = endGw;
    }

    return {
      thermsPerMwh: (34.1214 / ccgtEfficiency).toFixed(2),
      emissionsFactor: (0.1839 / ccgtEfficiency).toFixed(3),
      fuelCostPerMwh: fuelCostPerMwh.toFixed(2),
      carbonCostPerMwh: carbonCostPerMwh.toFixed(2),
      ccgtSrmc: ccgtSrmc.toFixed(2),
      cleanSparkSpread: cleanSparkSpread.toFixed(2),
      simulatedClearingPrice: simulatedClearingPrice.toFixed(2),
      clearingTechnology,
      stackPoints,
    };
  }, [nbpGasPence, ukEtsCarbon, ccgtEfficiency, simWindGw, simDemandGw, grid]);

  const activeSlide = BRIEFING_SLIDES[slideIndex];

  return (
    <div className="relative min-h-screen bg-[#090A0F] text-[#F1F5F9] overflow-x-hidden">
      <KineticWaveCanvas
        windSharePct={grid?.windSharePct ?? 35}
        currentPrice={grid?.currentPrice ?? 75}
      />

      <header className="relative z-20 sticky top-0 border-b border-white/[0.08] bg-[#090A0F]/85 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span
              className={`w-2 h-2 rounded-full ${
                grid?.isLive ? "bg-[#38BDF8]" : "bg-[#F59E0B]"
              }`}
            />
            <span className="font-mono text-xs tracking-wider text-slate-300">
              GB Wholesale Power Desk
            </span>
          </div>

          <nav className="hidden sm:flex items-center gap-8 text-xs text-slate-400">
            <a href="#clearing" className="hover:text-white transition-colors">
              Clearing Curve
            </a>
            <a href="#simulator" className="hover:text-white transition-colors">
              Merit-Order Lab
            </a>
            <a href="#methodology" className="hover:text-white transition-colors">
              Methodology &amp; Sources
            </a>
          </nav>

          <a
            href="https://www.linkedin.com/in/akira-nakajima-mizrahi/"
            target="_blank"
            rel="noreferrer"
            className="font-mono text-xs text-slate-300 hover:text-[#38BDF8] transition-colors"
          >
            Akira Nakajima Mizrahi
          </a>
        </div>
      </header>

      <section className="relative z-10 border-b border-white/[0.08]">
        <div className="max-w-6xl mx-auto px-6 py-20 md:py-28 grid grid-cols-1 lg:grid-cols-12 gap-14 items-end">
          <div className="lg:col-span-8 space-y-7">
            <div className="flex items-center gap-3">
              {BRIEFING_SLIDES.map((s, idx) => (
                <button
                  key={s.num}
                  onClick={() => setSlideIndex(idx)}
                  className="group flex items-center gap-2 py-1 focus:outline-none"
                >
                  <span
                    className={`h-[2px] w-10 rounded-full transition-all duration-300 ${
                      idx === slideIndex
                        ? "bg-[#38BDF8]"
                        : "bg-white/15 group-hover:bg-white/35"
                    }`}
                  />
                  <span
                    className={`font-mono text-[11px] transition-colors ${
                      idx === slideIndex ? "text-slate-200" : "text-slate-500"
                    }`}
                  >
                    {s.num}
                  </span>
                </button>
              ))}
            </div>

            <div key={activeSlide.num} className="space-y-5 animate-fade-up">
              <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#38BDF8]">
                {activeSlide.tag}
              </p>
              <h1 className="font-serif text-4xl sm:text-5xl md:text-[52px] font-normal tracking-tight text-white leading-[1.08]">
                {activeSlide.headline}
              </h1>
              <p className="text-base sm:text-lg text-slate-400 leading-relaxed max-w-2xl">
                {activeSlide.body}
              </p>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-4">
              {slideIndex < BRIEFING_SLIDES.length - 1 ? (
                <button
                  onClick={() => setSlideIndex(slideIndex + 1)}
                  className="px-5 py-2.5 rounded-full bg-white text-[#090A0F] text-sm font-medium hover:bg-slate-200 transition-colors"
                >
                  Next note ({slideIndex + 2} of 3)
                </button>
              ) : (
                <button
                  onClick={() =>
                    deskRef.current?.scrollIntoView({ behavior: "smooth" })
                  }
                  className="px-5 py-2.5 rounded-full bg-[#38BDF8] text-[#090A0F] text-sm font-medium hover:bg-[#7DD3FC] transition-colors"
                >
                  Open live desk
                </button>
              )}

              <button
                onClick={() =>
                  deskRef.current?.scrollIntoView({ behavior: "smooth" })
                }
                className="px-4 py-2.5 text-xs font-mono text-slate-400 hover:text-white transition-colors"
              >
                Jump to data
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 lg:border-l border-white/[0.08] lg:pl-10 space-y-6">
            <div>
              <a
                href="https://bmrs.elexon.co.uk/"
                target="_blank"
                rel="noreferrer"
                className="font-mono text-[11px] text-slate-400 hover:text-[#38BDF8] transition-colors underline underline-offset-4"
              >
                {grid ? grid.source : "Connecting to Elexon BMRS..."}
              </a>
              <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500 mt-4">
                System Clearing Price (SP {grid?.currentPeriod ?? "35"})
              </p>
              <p className="font-mono text-4xl sm:text-5xl font-medium text-white mt-1.5 tracking-tight">
                {grid ? `£${grid.currentPrice.toFixed(2)}` : "0.00"}
                <span className="text-sm font-normal text-slate-500">
                  {" "}
                  /MWh
                </span>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-6 pt-5 border-t border-white/[0.08]">
              <div>
                <p className="font-mono text-[11px] text-slate-500">
                  Wind Share
                </p>
                <p className="font-mono text-xl font-medium text-[#38BDF8] mt-1">
                  {grid ? `${grid.windSharePct}%` : "0.0%"}
                </p>
              </div>
              <div>
                <p className="font-mono text-[11px] text-slate-500">
                  Gas (CCGT) Share
                </p>
                <p className="font-mono text-xl font-medium text-[#F59E0B] mt-1">
                  {grid ? `${grid.gasSharePct}%` : "0.0%"}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="relative z-10 max-w-6xl mx-auto px-6 divide-y divide-white/[0.08]">
        <section id="clearing" ref={deskRef} className="py-20 space-y-12">
          <Reveal>
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#38BDF8]">
                  01 / Live Settlement &amp; Dispatch
                </p>
                <h2 className="font-serif text-3xl sm:text-4xl font-normal text-white mt-2">
                  Intraday Clearing Curve
                </h2>
              </div>
              <p className="text-sm text-slate-400 max-w-md">
                Half-hourly GB system prices across all 48 daily periods,
                alongside live metered output by fuel.
              </p>
            </div>
          </Reveal>

          <Reveal delayMs={80}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 py-6 border-y border-white/[0.08]">
              <div className="space-y-1.5">
                <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
                  Marginal Price-Setter
                </p>
                <p className="font-serif text-xl text-white">
                  {marketStats.marginalSetter}
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {marketStats.regimeNote}
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
                  Intraday Arbitrage Spread
                </p>
                <p className="font-mono text-2xl font-medium text-white">
                  £{marketStats.spread}
                  <span className="text-xs font-normal text-slate-500">
                    {" "}
                    /MWh
                  </span>
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Low of £{marketStats.minPoint?.price.toFixed(2) ?? "0.00"} to
                  high of £{marketStats.maxPoint?.price.toFixed(2) ?? "0.00"}.
                  That gap is the gross daily margin available to grid-scale
                  batteries.
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
                  24h Mean Clearing Price
                </p>
                <p className="font-mono text-2xl font-medium text-white">
                  £{marketStats.avgPrice}
                  <span className="text-xs font-normal text-slate-500">
                    {" "}
                    /MWh
                  </span>
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Simple average across settled half-hours on{" "}
                  {grid?.settlementDate ?? "the active day"}.
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
                  Metered GB Generation
                </p>
                <p className="font-mono text-2xl font-medium text-[#38BDF8]">
                  {grid ? `${grid.totalDemandGw} GW` : "0.00 GW"}
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Transmission-metered output across domestic plants and
                  European interconnectors.
                </p>
              </div>
            </div>
          </Reveal>

          <Reveal delayMs={140}>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 pt-2">
              <div className="lg:col-span-7 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-medium text-slate-200">
                    Half-Hourly System Price (£/MWh)
                  </h3>
                  <div className="flex items-center gap-2 font-mono text-[11px]">
                    {marketStats.minPoint && (
                      <button
                        onClick={() =>
                          setSelectedPeriod(marketStats.minPoint!.period)
                        }
                        className="px-2.5 py-1 rounded-full border border-white/15 text-slate-300 hover:border-[#38BDF8] hover:text-white transition-colors"
                      >
                        Trough ({marketStats.minPoint.time})
                      </button>
                    )}
                    {marketStats.maxPoint && (
                      <button
                        onClick={() =>
                          setSelectedPeriod(marketStats.maxPoint!.period)
                        }
                        className="px-2.5 py-1 rounded-full border border-white/15 text-slate-300 hover:border-[#38BDF8] hover:text-white transition-colors"
                      >
                        Peak ({marketStats.maxPoint.time})
                      </button>
                    )}
                    {grid && (
                      <button
                        onClick={() => setSelectedPeriod(grid.currentPeriod)}
                        className="px-2.5 py-1 rounded-full border border-white/15 text-slate-300 hover:border-[#38BDF8] hover:text-white transition-colors"
                      >
                        Latest
                      </button>
                    )}
                  </div>
                </div>

                {inspectedPeriod && (
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-white/[0.03] border border-white/[0.08] px-4 py-2.5 text-xs font-mono">
                    <span className="text-slate-300">
                      SP {String(inspectedPeriod.period).padStart(2, "0")} (
                      {inspectedPeriod.time} UTC)
                    </span>
                    <span className="text-[#38BDF8]">
                      £{inspectedPeriod.price.toFixed(2)}/MWh
                    </span>
                    <span className="text-slate-400">
                      NIV: {inspectedPeriod.niv > 0 ? "+" : ""}
                      {inspectedPeriod.niv} MWh
                    </span>
                  </div>
                )}

                <div className="h-80 w-full pt-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={grid?.prices ?? []}
                      onClick={(state) => {
                        const pt = (
                          state as {
                            activePayload?: Array<{ payload?: SettlementPoint }>;
                          }
                        )?.activePayload?.[0]?.payload;
                        if (pt?.period) {
                          setSelectedPeriod(pt.period);
                        }
                      }}
                    >
                      <defs>
                        <linearGradient id="cobaltGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop
                            offset="5%"
                            stopColor="#38BDF8"
                            stopOpacity={0.28}
                          />
                          <stop
                            offset="95%"
                            stopColor="#38BDF8"
                            stopOpacity={0.0}
                          />
                        </linearGradient>
                      </defs>
                      <XAxis
                        dataKey="time"
                        stroke="rgba(255,255,255,0.2)"
                        tick={{ fontSize: 11, fill: "#94A3B8" }}
                        interval={5}
                      />
                      <YAxis
                        stroke="rgba(255,255,255,0.2)"
                        tick={{ fontSize: 11, fill: "#94A3B8" }}
                        unit="£"
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0F172A",
                          borderColor: "rgba(255,255,255,0.15)",
                          borderRadius: "8px",
                          color: "#F8FAFC",
                          fontSize: "12px",
                          fontFamily: "var(--font-mono)",
                        }}
                      />
                      <ReferenceLine
                        y={0}
                        stroke="rgba(255,255,255,0.2)"
                        strokeDasharray="4 4"
                      />
                      {inspectedPeriod && (
                        <ReferenceLine
                          x={inspectedPeriod.time}
                          stroke="#38BDF8"
                          strokeDasharray="3 3"
                        />
                      )}
                      <Area
                        type="monotone"
                        dataKey="price"
                        name="System Price (£/MWh)"
                        stroke="#38BDF8"
                        strokeWidth={2}
                        fill="url(#cobaltGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">
                  Click any point on the chart to inspect that 30-minute
                  window. Prices usually dip between 01:00 and 05:00 UTC when
                  wind covers low overnight load, then jump after 16:00 as
                  solar drops off and gas ramps up.
                </p>
              </div>

              <div className="lg:col-span-5 space-y-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-medium text-slate-200">
                    Live Generation Dispatch
                  </h3>
                  <span className="font-mono text-[11px] text-slate-500">
                    MW &amp; Share
                  </span>
                </div>

                <div className="divide-y divide-white/[0.06] border-t border-white/[0.08]">
                  {(grid?.generation ?? []).map((item, idx) => {
                    const barColor =
                      item.category === "zero-carbon"
                        ? "bg-[#38BDF8]"
                        : item.category === "thermal"
                        ? "bg-[#F59E0B]"
                        : "bg-slate-400";

                    return (
                      <div key={`${item.fuel}-${idx}`} className="py-3.5 space-y-2">
                        <div className="flex items-baseline justify-between text-xs">
                          <span className="text-slate-200">{item.fuel}</span>
                          <span className="font-mono text-slate-400">
                            {item.mw.toLocaleString()} MW ({item.sharePct}%)
                          </span>
                        </div>
                        <div className="w-full h-1 bg-white/[0.07] rounded-full overflow-hidden">
                          <div
                            className={`h-full ${barColor} rounded-full transition-all duration-700`}
                            style={{ width: `${Math.min(100, item.sharePct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap gap-5 pt-2 font-mono text-[11px] text-slate-400">
                  <span className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#38BDF8]" />
                    Zero-Carbon
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                    Thermal Gas
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-slate-400" />
                    Interconnectors
                  </span>
                </div>
              </div>
            </div>
          </Reveal>
        </section>

        <section id="simulator" className="py-20 space-y-12">
          <Reveal>
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#38BDF8]">
                  02 / Supply Stack &amp; Unit Economics
                </p>
                <h2 className="font-serif text-3xl sm:text-4xl font-normal text-white mt-2">
                  Merit-Order &amp; Clean Spark Spread
                </h2>
              </div>
              <p className="text-sm text-slate-400 max-w-md">
                Change fuel costs, carbon permits, or wind output to see where
                supply meets demand and what gas plants earn.
              </p>
            </div>
          </Reveal>

          <Reveal delayMs={60}>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-[11px] text-slate-500 mr-2">
                Scenarios:
              </span>
              <button
                onClick={resetToLiveBaseline}
                className={`px-3.5 py-1.5 rounded-full font-mono text-xs transition-colors ${
                  activePreset === "live"
                    ? "bg-white text-[#090A0F] font-medium"
                    : "border border-white/15 text-slate-300 hover:border-white/40"
                }`}
              >
                Live Baseline
              </button>
              {REGIME_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  onClick={() => applyPreset(preset)}
                  className={`px-3.5 py-1.5 rounded-full font-mono text-xs transition-colors ${
                    activePreset === preset.id
                      ? "bg-[#38BDF8] text-[#090A0F] font-medium"
                      : "border border-white/15 text-slate-300 hover:border-white/40"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </Reveal>

          <Reveal delayMs={110}>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
              <div className="lg:col-span-5 space-y-6">
                <div className="space-y-5">
                  <div>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-200">
                        NBP Wholesale Gas Price
                      </span>
                      <span className="font-mono text-[#F59E0B]">
                        {nbpGasPence} p / therm
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1 mb-2.5">
                      UK forward gas price. At {Math.round(ccgtEfficiency * 100)}
                      % efficiency, generating 1 MWh of electricity burns{" "}
                      {meritModel.thermsPerMwh} therms.
                    </p>
                    <input
                      type="range"
                      min={40}
                      max={220}
                      step={2}
                      value={nbpGasPence}
                      onChange={(e) => {
                        setActivePreset("custom");
                        setNbpGasPence(Number(e.target.value));
                      }}
                      className="w-full"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-200">
                        UK ETS Carbon Allowance
                      </span>
                      <span className="font-mono text-white">
                        £{ukEtsCarbon} / tCO2
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1 mb-2.5">
                      Carbon permit price. Burning gas releases 0.1839 tCO2 per
                      thermal MWh ({meritModel.emissionsFactor} tCO2 per MWh of
                      power).
                    </p>
                    <input
                      type="range"
                      min={15}
                      max={110}
                      step={1}
                      value={ukEtsCarbon}
                      onChange={(e) => {
                        setActivePreset("custom");
                        setUkEtsCarbon(Number(e.target.value));
                      }}
                      className="w-full"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-200">
                        Wind &amp; Solar Output
                      </span>
                      <span className="font-mono text-[#38BDF8]">
                        {simWindGw.toFixed(1)} GW
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1 mb-2.5">
                      Zero-marginal-cost power dispatches first, shoving thermal
                      plants further up the curve.
                    </p>
                    <input
                      type="range"
                      min={1}
                      max={22}
                      step={0.5}
                      value={simWindGw}
                      onChange={(e) => {
                        setActivePreset("custom");
                        setSimWindGw(Number(e.target.value));
                      }}
                      className="w-full"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-200">
                        National Demand Load
                      </span>
                      <span className="font-mono text-white">
                        {simDemandGw.toFixed(1)} GW
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1 mb-2.5">
                      Total GB load. Where this vertical line hits the supply
                      curve sets the market price.
                    </p>
                    <input
                      type="range"
                      min={18}
                      max={42}
                      step={0.5}
                      value={simDemandGw}
                      onChange={(e) => {
                        setActivePreset("custom");
                        setSimDemandGw(Number(e.target.value));
                      }}
                      className="w-full"
                    />
                  </div>

                  <div className="pt-1">
                    <div className="flex items-center justify-between text-xs mb-2.5">
                      <span className="text-slate-300">
                        CCGT Plant Thermal Efficiency
                      </span>
                      <span className="font-mono text-slate-500">
                        Heat Rate
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                      {[
                        { val: 0.48, label: "48% Legacy" },
                        { val: 0.5, label: "50% Base" },
                        { val: 0.55, label: "55% H-Class" },
                      ].map((opt) => (
                        <button
                          key={opt.val}
                          onClick={() => setCcgtEfficiency(opt.val)}
                          className={`py-2 rounded-lg border text-center transition-colors ${
                            ccgtEfficiency === opt.val
                              ? "bg-white text-[#090A0F] border-white font-medium"
                              : "border-white/15 text-slate-400 hover:border-white/35"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="border-t border-white/[0.08] pt-5 space-y-2.5 text-xs">
                  <p className="font-mono uppercase tracking-wider text-slate-500">
                    CCGT Short-Run Marginal Cost (SRMC)
                  </p>
                  <div className="flex justify-between text-slate-300">
                    <span>
                      Gas Fuel Input ({Math.round(ccgtEfficiency * 100)}% Eff.)
                    </span>
                    <span className="font-mono">
                      £{meritModel.fuelCostPerMwh}/MWh
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>UK ETS Carbon Compliance</span>
                    <span className="font-mono">
                      £{meritModel.carbonCostPerMwh}/MWh
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>Variable O&amp;M (DESNZ Benchmark)</span>
                    <span className="font-mono">£2.50/MWh</span>
                  </div>
                  <div className="flex justify-between pt-2.5 border-t border-white/[0.08] font-medium text-sm text-white">
                    <span>Total CCGT Marginal Cost</span>
                    <span className="font-mono text-[#F59E0B]">
                      £{meritModel.ccgtSrmc}/MWh
                    </span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pb-6 border-b border-white/[0.08]">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
                      Modelled Clearing Price
                    </p>
                    <p className="font-mono text-3xl sm:text-4xl font-medium text-white mt-1.5">
                      £{meritModel.simulatedClearingPrice}
                      <span className="text-xs font-normal text-slate-500">
                        {" "}
                        /MWh
                      </span>
                    </p>
                    <p className="text-xs text-slate-400 mt-1.5">
                      Marginal unit at {simDemandGw.toFixed(1)} GW:{" "}
                      <strong className="text-slate-200">
                        {meritModel.clearingTechnology}
                      </strong>
                    </p>
                  </div>

                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
                      Clean Spark Spread (vs. Live Spot)
                    </p>
                    <p
                      className={`font-mono text-3xl sm:text-4xl font-medium mt-1.5 ${
                        Number(meritModel.cleanSparkSpread) >= 0
                          ? "text-[#38BDF8]"
                          : "text-[#F59E0B]"
                      }`}
                    >
                      {Number(meritModel.cleanSparkSpread) >= 0 ? "+" : ""}£
                      {meritModel.cleanSparkSpread}
                      <span className="text-xs font-normal text-slate-500">
                        {" "}
                        /MWh
                      </span>
                    </p>
                    <p className="text-xs text-slate-400 mt-1.5">
                      Spot power price minus CCGT marginal cost. Below zero,
                      running baseload gas loses money.
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-medium text-slate-200">
                      GB Merit-Order Supply Curve (£/MWh vs. Cumulative GW)
                    </h3>
                    <span className="font-mono text-[11px] text-[#F59E0B]">
                      Demand = {simDemandGw.toFixed(1)} GW
                    </span>
                  </div>

                  <div className="h-80 w-full pt-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={meritModel.stackPoints}>
                        <XAxis
                          type="number"
                          dataKey="gw"
                          domain={[0, 46]}
                          unit=" GW"
                          stroke="rgba(255,255,255,0.2)"
                          tick={{ fontSize: 11, fill: "#94A3B8" }}
                        />
                        <YAxis
                          domain={[-20, 190]}
                          unit="£"
                          stroke="rgba(255,255,255,0.2)"
                          tick={{ fontSize: 11, fill: "#94A3B8" }}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "#0F172A",
                            borderColor: "rgba(255,255,255,0.15)",
                            borderRadius: "8px",
                            color: "#F8FAFC",
                            fontSize: "12px",
                            fontFamily: "var(--font-mono)",
                          }}
                        />
                        <ReferenceLine
                          x={simDemandGw}
                          stroke="#F59E0B"
                          strokeWidth={1.5}
                          strokeDasharray="4 4"
                        />
                        <Line
                          type="stepAfter"
                          dataKey="cost"
                          name="Marginal Cost (£/MWh)"
                          stroke="#38BDF8"
                          strokeWidth={2}
                          dot={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>

                  <p className="text-xs text-slate-400 leading-relaxed">
                    Each step is a generation tier ranked by short-run marginal
                    cost. Push wind past 17 GW and thermal plants get shoved
                    right of the demand line, leaving zero-cost renewables to
                    clear the market.
                  </p>
                </div>
              </div>
            </div>
          </Reveal>
        </section>

        <section id="methodology" className="py-20 space-y-12">
          <Reveal>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-14">
              <div className="lg:col-span-7 space-y-6">
                <div className="space-y-4">
                  <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#38BDF8]">
                    03 / Market Rules &amp; Primary Sources
                  </p>
                  <h2 className="font-serif text-3xl font-normal text-white">
                    How Pay-as-Clear Auctions Work in GB
                  </h2>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    Great Britain settles wholesale power in 48 half-hourly
                    windows each day. Generators bid their short-run marginal
                    cost: gas plus carbon permits for thermal plants, and
                    roughly zero for wind, solar, and nuclear.
                  </p>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    Elexon and NESO stack those bids from cheapest to dearest
                    until supply matches demand. Every generator that gets
                    dispatched receives the price of the last unit needed. Cheap
                    renewables pocket the difference when gas sets the price,
                    and households stay exposed to gas spikes until clean power
                    covers 100% of load.
                  </p>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    <strong className="text-slate-200">
                      Why prices go negative:
                    </strong>{" "}
                    When strong winds hit overnight during low demand or grid
                    bottlenecks, wind farms bid below £0/MWh to keep running
                    rather than lose subsidy payments. Grid batteries and heavy
                    industry effectively get paid to take the excess power off
                    the system.
                  </p>
                </div>

                <div className="border-t border-white/[0.08] pt-6 space-y-3">
                  <p className="font-mono text-xs uppercase tracking-wider text-slate-500">
                    Data Feeds &amp; Methodology Sources
                  </p>
                  <ul className="divide-y divide-white/[0.06] border-t border-white/[0.08]">
                    {PRIMARY_SOURCES.map((src) => (
                      <li key={src.title} className="py-3 text-xs">
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-slate-200 hover:text-[#38BDF8] underline underline-offset-4 transition-colors"
                        >
                          {src.title}
                        </a>
                        <p className="text-slate-400 mt-1">{src.detail}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="lg:col-span-5 lg:border-l border-white/[0.08] lg:pl-10 space-y-5">
                <p className="font-mono text-xs uppercase tracking-wider text-slate-500">
                  Author
                </p>
                <h3 className="font-serif text-2xl text-white">
                  Akira Nakajima Mizrahi
                </h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  First-year BSc Economics at University College London. I
                  build quantitative tools around market structure, commodity
                  spreads, and corporate financial risk.
                </p>
                <div className="pt-2 flex flex-wrap gap-3 text-xs font-mono">
                  <a
                    href="https://www.linkedin.com/in/akira-nakajima-mizrahi/"
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2.5 rounded-full bg-white text-[#090A0F] font-medium hover:bg-slate-200 transition-colors"
                  >
                    LinkedIn
                  </a>
                  <a
                    href="https://github.com/kiwianm-max/fx-stress-tester"
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2.5 rounded-full border border-white/15 text-slate-300 hover:border-white/40 transition-colors"
                  >
                    GitHub Source
                  </a>
                  <a
                    href="https://bmrs.elexon.co.uk/api-documentation"
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2.5 rounded-full border border-white/15 text-slate-300 hover:border-white/40 transition-colors"
                  >
                    Elexon API
                  </a>
                </div>
              </div>
            </div>
          </Reveal>
        </section>
      </main>
    </div>
  );
}