"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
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

type TabId = "market" | "simulator" | "architecture";
type LedgerFilter = "all" | "peak" | "cheapest" | "short";

const SCENARIOS = [
  {
    id: "wind-surge",
    label: "Gale-Force Wind",
    gas: 82,
    carbon: 38,
    wind: 19.5,
    demand: 26.0,
  },
  {
    id: "winter-freeze",
    label: "Calm Winter Freeze",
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
    detail: "Half-hourly system prices and five-minute generation outturn feeds.",
    url: "https://bmrs.elexon.co.uk/api-documentation",
  },
  {
    title: "Elexon Imbalance Pricing Guidance",
    detail:
      "Methodology governing Net Imbalance Volume and single system clearing prices.",
    url: "https://www.elexon.co.uk/bsc/imbalance-pricing/",
  },
  {
    title: "NESO Data Portal",
    detail:
      "National Energy System Operator demand forecasts and carbon intensity telemetry.",
    url: "https://www.neso.energy/data-portal",
  },
  {
    title: "DESNZ Electricity Generation Costs",
    detail:
      "UK government thermal efficiency and variable operating cost benchmarks for gas turbines.",
    url: "https://www.gov.uk/government/collections/electricity-generation-costs",
  },
  {
    title: "Ofgem Wholesale Market Indicators",
    detail:
      "Regulatory tracking of forward clean spark spreads and NBP natural gas contracts.",
    url: "https://www.ofgem.gov.uk/energy-data-and-research/data-portal/wholesale-market-indicators",
  },
];

export default function UKPowerMarketsPage() {
  const [parchmentMode, setParchmentMode] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<TabId>("market");
  const [grid, setGrid] = useState<GridPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState<number | null>(null);
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilter>("all");

  // Merit-order simulator inputs
  const [activeScenario, setActiveScenario] = useState<string>("live");
  const [gasPricePence, setGasPricePence] = useState<number>(92);
  const [carbonPriceGbp, setCarbonPriceGbp] = useState<number>(40);
  const [plantEfficiency, setPlantEfficiency] = useState<number>(0.5);
  const [windOutputGw, setWindOutputGw] = useState<number>(11.5);
  const [nationalDemandGw, setNationalDemandGw] = useState<number>(33.0);

  // Battery arbitrage inputs
  const [batteryMw, setBatteryMw] = useState<number>(50);
  const [batteryHours, setBatteryHours] = useState<number>(2);
  const [roundTripEff, setRoundTripEff] = useState<number>(0.86);

  const loadTelemetry = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/grid", { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as GridPayload;
      setGrid(data);
      setFeedError(null);
      setSelectedPeriod(data.currentPeriod);
      if (data.totalDemandGw > 0) {
        setNationalDemandGw(Number(data.totalDemandGw.toFixed(1)));
        const windItem = data.generation?.find((g) =>
          g.fuel.startsWith("Wind")
        );
        if (windItem) {
          setWindOutputGw(Number((windItem.mw / 1000).toFixed(1)));
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Feed unavailable";
      setFeedError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTelemetry();
  }, [loadTelemetry]);

  const resetToLive = () => {
    setActiveScenario("live");
    setGasPricePence(92);
    setCarbonPriceGbp(40);
    setPlantEfficiency(0.5);
    if (grid && grid.totalDemandGw > 0) {
      setNationalDemandGw(Number(grid.totalDemandGw.toFixed(1)));
      const windItem = grid.generation?.find((g) => g.fuel.startsWith("Wind"));
      if (windItem) {
        setWindOutputGw(Number((windItem.mw / 1000).toFixed(1)));
      }
    }
  };

  const applyScenario = (scenario: (typeof SCENARIOS)[number]) => {
    setActiveScenario(scenario.id);
    setGasPricePence(scenario.gas);
    setCarbonPriceGbp(scenario.carbon);
    setWindOutputGw(scenario.wind);
    setNationalDemandGw(scenario.demand);
  };

  const analytics = useMemo(() => {
    const zeroCarbonShare = (grid?.generation ?? [])
      .filter((g) => g.category === "zero-carbon")
      .reduce((acc, g) => acc + g.sharePct, 0);

    const interconnectorShare = (grid?.generation ?? [])
      .filter((g) => g.category === "interconnector")
      .reduce((acc, g) => acc + g.sharePct, 0);

    if (!grid || !Array.isArray(grid.prices) || grid.prices.length === 0) {
      return {
        minPoint: null as SettlementPoint | null,
        maxPoint: null as SettlementPoint | null,
        spread: 0,
        baseloadAvg: 0,
        peakloadAvg: 0,
        shortPeriodsCount: 0,
        zeroCarbonShare: Number(zeroCarbonShare.toFixed(1)),
        interconnectorShare: Number(interconnectorShare.toFixed(1)),
        marginalSetter: "Combined-Cycle Gas Turbines",
        dispatchBrief:
          "Gas-fired generators remain the marginal arbiter of wholesale power rates across Great Britain, passing natural gas and carbon compliance costs directly into half-hourly clearing prices.",
      };
    }

    let minPoint = grid.prices[0];
    let maxPoint = grid.prices[0];
    let totalSum = 0;
    let peakSum = 0;
    let peakCount = 0;
    let shortPeriodsCount = 0;

    for (const pt of grid.prices) {
      if (pt.price < minPoint.price) minPoint = pt;
      if (pt.price > maxPoint.price) maxPoint = pt;
      totalSum += pt.price;
      if (pt.niv > 0) shortPeriodsCount += 1;

      if (pt.period >= 15 && pt.period <= 38) {
        peakSum += pt.price;
        peakCount += 1;
      }
    }

    const baseloadAvg = totalSum / grid.prices.length;
    const peakloadAvg = peakCount > 0 ? peakSum / peakCount : baseloadAvg;
    const spread = maxPoint.price - minPoint.price;

    let marginalSetter = "Combined-Cycle Gas Turbines";
    let dispatchBrief = `Zero-carbon sources supply ${zeroCarbonShare.toFixed(
      1
    )}% of British generation, yet gas turbines still provide ${
      grid.gasSharePct
    }% of output. Because Great Britain's pay-as-clear auction awards the marginal bid to every dispatched generator, thermal fuel costs continue to anchor the wholesale price at £${grid.currentPrice.toFixed(
      2
    )}/MWh.`;

    if (grid.currentPrice <= 5) {
      marginalSetter = "Curtailed Wind Generation";
      dispatchBrief = `Surplus wind output has saturated local demand and transmission bottlenecks, driving clearing prices to £${grid.currentPrice.toFixed(
        2
      )}/MWh. Subsidised wind farms bid below zero to avoid curtailment, paying batteries and industrial users to absorb excess megawatts.`;
    } else if (grid.currentPrice < 48) {
      marginalSetter = "Continental Interconnectors & Hydro";
      dispatchBrief = `Abundant renewable output (${zeroCarbonShare.toFixed(
        1
      )}% of supply) has displaced domestic gas plants from the active merit order, leaving European subsea cables and hydro storage to clear the market at £${grid.currentPrice.toFixed(
        2
      )}/MWh.`;
    } else if (grid.currentPrice > 135) {
      marginalSetter = "Open-Cycle Peaking Gas & Storage";
      dispatchBrief = `Tight system margins have pulled high-cost open-cycle gas peakers and grid batteries onto the margin, lifting the wholesale settlement rate to £${grid.currentPrice.toFixed(
        2
      )}/MWh.`;
    }

    return {
      minPoint,
      maxPoint,
      spread,
      baseloadAvg,
      peakloadAvg,
      shortPeriodsCount,
      zeroCarbonShare: Number(zeroCarbonShare.toFixed(1)),
      interconnectorShare: Number(interconnectorShare.toFixed(1)),
      marginalSetter,
      dispatchBrief,
    };
  }, [grid]);

  const inspectedPeriod = useMemo(() => {
    if (!grid || !Array.isArray(grid.prices) || grid.prices.length === 0) {
      return null;
    }
    return (
      grid.prices.find((p) => p.period === selectedPeriod) ??
      grid.prices[grid.prices.length - 1]
    );
  }, [grid, selectedPeriod]);

  const filteredLedger = useMemo(() => {
    if (!grid?.prices) return [];
    if (ledgerFilter === "peak") {
      return grid.prices.filter((p) => p.period >= 15 && p.period <= 38);
    }
    if (ledgerFilter === "short") {
      return grid.prices.filter((p) => p.niv > 0);
    }
    if (ledgerFilter === "cheapest") {
      return [...grid.prices].sort((a, b) => a.price - b.price).slice(0, 8);
    }
    return grid.prices;
  }, [grid, ledgerFilter]);

  const simulation = useMemo(() => {
    const fuelCostPerMwh = ((gasPricePence / 100) * 34.1214) / plantEfficiency;
    const carbonCostPerMwh = carbonPriceGbp * (0.1839 / plantEfficiency);
    const variableOm = 2.5;
    const gasMarginalCost = fuelCostPerMwh + carbonCostPerMwh + variableOm;

    const liveSpotPrice = grid?.currentPrice ?? 78.0;
    const sparkSpread = liveSpotPrice - gasMarginalCost;

    const stack = [
      { label: "Nuclear & Biomass", capacityGw: 6.4, cost: 12 },
      {
        label: "Wind & Solar",
        capacityGw: Math.max(0.5, windOutputGw),
        cost: windOutputGw > 16 ? -10 : 0,
      },
      { label: "European Interconnectors", capacityGw: 3.6, cost: 54 },
      {
        label: "Modern CCGT Fleet",
        capacityGw: 10.5,
        cost: Number(gasMarginalCost.toFixed(2)),
      },
      {
        label: "Legacy CCGT Fleet",
        capacityGw: 8.5,
        cost: Number((gasMarginalCost * 1.15).toFixed(2)),
      },
      { label: "Peaking OCGT & Batteries", capacityGw: 5.5, cost: 168 },
    ];

    let cumGw = 0;
    let clearingPrice = 168;
    let marginalTech = "Peaking OCGT & Batteries";
    let cleared = false;

    const curvePoints: { gw: number; cost: number; tech: string }[] = [
      { gw: 0, cost: stack[0].cost, tech: stack[0].label },
    ];

    for (const tier of stack) {
      const startGw = cumGw;
      const endGw = Number((cumGw + tier.capacityGw).toFixed(2));
      curvePoints.push({ gw: startGw, cost: tier.cost, tech: tier.label });
      curvePoints.push({ gw: endGw, cost: tier.cost, tech: tier.label });

      if (!cleared && nationalDemandGw <= endGw) {
        clearingPrice = tier.cost;
        marginalTech = tier.label;
        cleared = true;
      }
      cumGw = endGw;
    }

    let verdict = "";
    if (clearingPrice <= 12) {
      verdict = `Zero-marginal-cost and baseload renewables satisfy all ${nationalDemandGw.toFixed(
        1
      )} GW of national load. Thermal generators are pushed out of the auction, collapsing the wholesale clearing rate to £${clearingPrice.toFixed(
        2
      )}/MWh.`;
    } else if (clearingPrice === 54) {
      verdict = `Domestic wind and nuclear cover the bulk of demand, leaving subsea interconnectors to supply the final megawatt and clear the market at £54.00/MWh.`;
    } else if (clearingPrice === 168) {
      verdict = `Demand of ${nationalDemandGw.toFixed(
        1
      )} GW exhausts combined-cycle gas capacity, pulling high-cost open-cycle peaking units onto the margin at £168.00/MWh.`;
    } else {
      verdict = `At ${gasPricePence}p/therm and £${carbonPriceGbp}/tCO2, a gas generator requires £${clearingPrice.toFixed(
        2
      )}/MWh to recover fuel and carbon compliance costs. Because thermal capacity is still needed to meet ${nationalDemandGw.toFixed(
        1
      )} GW, gas dictates the clearing rate for the entire grid.`;
    }

    const chargePrice = analytics.minPoint?.price ?? 35;
    const dischargePrice = analytics.maxPoint?.price ?? 115;
    const capacityMwh = batteryMw * batteryHours;
    const dailyArbitrageGbp =
      capacityMwh * (dischargePrice - chargePrice / roundTripEff);
    const annualisedArbitrageK = (dailyArbitrageGbp * 365) / 1000;

    return {
      thermsPerMwh: (34.1214 / plantEfficiency).toFixed(2),
      emissionsFactor: (0.1839 / plantEfficiency).toFixed(3),
      fuelCostPerMwh: fuelCostPerMwh.toFixed(2),
      carbonCostPerMwh: carbonCostPerMwh.toFixed(2),
      gasMarginalCost: gasMarginalCost.toFixed(2),
      sparkSpread: sparkSpread.toFixed(2),
      clearingPrice: clearingPrice.toFixed(2),
      marginalTech,
      curvePoints,
      verdict,
      chargePrice: chargePrice.toFixed(2),
      dischargePrice: dischargePrice.toFixed(2),
      dailyArbitrageGbp: Math.max(0, dailyArbitrageGbp).toFixed(0),
      annualisedArbitrageK: Math.max(0, annualisedArbitrageK).toFixed(1),
    };
  }, [
    gasPricePence,
    carbonPriceGbp,
    plantEfficiency,
    windOutputGw,
    nationalDemandGw,
    grid,
    analytics,
    batteryMw,
    batteryHours,
    roundTripEff,
  ]);

  const exportCsv = () => {
    if (!grid?.prices?.length) return;
    const header = "Settlement_Period,Time_UTC,System_Price_GBP_MWh,NIV_MWh\n";
    const rows = grid.prices
      .map((p) => `${p.period},${p.time},${p.price.toFixed(2)},${p.niv}`)
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gb-power-settlement-${grid.settlementDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Low-glare Evening Broadsheet (default) vs. Muted Stone Parchment
  const t = parchmentMode
    ? {
        page: "bg-[#DDD5C7] text-[#1C1A17]",
        header: "bg-[#DDD5C7]/95 border-[#1C1A17]/15",
        surface: "bg-[#D3C9B9] border-[#1C1A17]/15",
        surfaceInset: "bg-[#E4DDD1] border-[#1C1A17]/12",
        border: "border-[#1C1A17]/15",
        divideX: "lg:divide-[#1C1A17]/15",
        divideY: "divide-[#1C1A17]/12",
        textPrimary: "text-[#1C1A17]",
        textSecondary: "text-[#3D3934]",
        textMuted: "text-[#5E5850]",
        teal: "text-[#0B666E]",
        tealBg: "bg-[#0B666E]",
        tealBorder: "border-[#0B666E]",
        claret: "text-[#8A1438]",
        claretBg: "bg-[#8A1438]",
        chartTeal: "#0B666E",
        chartClaret: "#8A1438",
        gridStroke: "rgba(28,26,23,0.12)",
        tickFill: "#524D46",
        tooltipBg: "#E6DFD3",
        tooltipBorder: "rgba(28,26,23,0.2)",
        tooltipText: "#1C1A17",
        pillActive: "bg-[#1C1A17] text-[#E4DDD1] border-[#1C1A17]",
        pillIdle: "border-[#1C1A17]/20 text-[#2E2B27] hover:border-[#1C1A17]/50",
        sliderAccent: "accent-[#0B666E]",
      }
    : {
        page: "bg-[#0C0F14] text-[#EAE5DC]",
        header: "bg-[#0C0F14]/95 border-white/[0.08]",
        surface: "bg-[#131720] border-white/[0.08]",
        surfaceInset: "bg-[#171C27] border-white/[0.07]",
        border: "border-white/[0.08]",
        divideX: "lg:divide-white/[0.08]",
        divideY: "divide-white/[0.07]",
        textPrimary: "text-[#EAE5DC]",
        textSecondary: "text-[#B5AEA4]",
        textMuted: "text-[#7E7870]",
        teal: "text-[#36B5B5]",
        tealBg: "bg-[#36B5B5]",
        tealBorder: "border-[#36B5B5]",
        claret: "text-[#D96B84]",
        claretBg: "bg-[#D96B84]",
        chartTeal: "#36B5B5",
        chartClaret: "#D96B84",
        gridStroke: "rgba(234,229,220,0.09)",
        tickFill: "#8C857B",
        tooltipBg: "#151A24",
        tooltipBorder: "rgba(234,229,220,0.16)",
        tooltipText: "#EAE5DC",
        pillActive: "bg-[#EAE5DC] text-[#0C0F14] border-[#EAE5DC]",
        pillIdle: "border-white/[0.12] text-[#B5AEA4] hover:border-white/30",
        sliderAccent: "accent-[#36B5B5]",
      };

  const tabs: { id: TabId; num: string; label: string }[] = [
    { id: "market", num: "01", label: "Live Market & Dispatch" },
    { id: "simulator", num: "02", label: "Price & Margin Simulator" },
    { id: "architecture", num: "03", label: "Market Architecture" },
  ];

  return (
    <div className={`min-h-screen transition-colors duration-200 ${t.page}`}>
      {/* Masthead */}
      <header className={`sticky top-0 z-30 border-b backdrop-blur-md ${t.header}`}>
        <div className="max-w-6xl mx-auto px-6 h-13 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span
              className={`w-2 h-2 rounded-full ${
                grid?.isLive ? t.tealBg : t.claretBg
              }`}
            />
            <span className={`font-mono text-xs tracking-wider uppercase ${t.textPrimary}`}>
              UK Power &amp; Markets
            </span>
            <span className={`hidden sm:inline font-mono text-[11px] ${t.textMuted}`}>
              / Elexon BMRS
            </span>
          </div>

          <div className={`hidden lg:flex items-center gap-6 font-mono text-[11px] ${t.textSecondary}`}>
            <span>
              Spot (SP {grid?.currentPeriod ?? "35"}):{" "}
              <strong className={t.textPrimary}>
                {grid ? `£${grid.currentPrice.toFixed(2)}/MWh` : "Syncing"}
              </strong>
            </span>
            <span>
              Zero-Carbon:{" "}
              <strong className={t.teal}>{analytics.zeroCarbonShare}%</strong>
            </span>
            <span>
              Gas Share:{" "}
              <strong className={t.claret}>
                {grid ? `${grid.gasSharePct}%` : "0.0%"}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={loadTelemetry}
              disabled={loading}
              className={`px-2.5 py-1 rounded border font-mono text-[11px] transition-colors ${t.pillIdle}`}
            >
              {loading ? "Syncing" : "Refresh"}
            </button>
            <button
              type="button"
              onClick={() => setParchmentMode((prev) => !prev)}
              className={`px-2.5 py-1 rounded border font-mono text-[11px] transition-colors ${t.pillIdle}`}
            >
              {parchmentMode ? "Evening" : "Parchment"}
            </button>
            <a
              href="https://www.linkedin.com/in/akira-nakajima-mizrahi/"
              target="_blank"
              rel="noreferrer"
              className={`hidden sm:inline font-mono text-xs underline underline-offset-4 ml-1 ${t.textSecondary} hover:opacity-80`}
            >
              Akira Nakajima Mizrahi
            </a>
          </div>
        </div>
      </header>

      {/* Editorial Lead & Underline Navigation */}
      <section className={`border-b ${t.border}`}>
        <div className="max-w-6xl mx-auto px-6 pt-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-8 items-end">
            <div className="lg:col-span-8 space-y-2.5">
              <p className={`font-mono text-[11px] uppercase tracking-[0.15em] font-medium ${t.claret}`}>
                Great Britain Wholesale Electricity
              </p>
              <h1 className={`font-serif text-3xl sm:text-[42px] font-normal tracking-tight leading-[1.08] ${t.textPrimary}`}>
                Gas dictates the clearing price of British electricity
              </h1>
              <p className={`text-sm sm:text-[15px] max-w-2xl leading-relaxed ${t.textSecondary}`}>
                Under Great Britain&apos;s pay-as-clear auction rules, gas-fired
                turbines set the wholesale rate for every megawatt-hour sold,
                even when wind and nuclear supply the bulk of the grid.
              </p>
            </div>

            <div className={`lg:col-span-4 rounded-lg border p-4 space-y-2 ${t.surface}`}>
              <div className="flex items-center justify-between">
                <span className={`font-mono text-[10px] uppercase tracking-wider ${t.textMuted}`}>
                  System Clearing Price
                </span>
                <a
                  href="https://bmrs.elexon.co.uk/"
                  target="_blank"
                  rel="noreferrer"
                  className={`font-mono text-[11px] underline underline-offset-4 ${t.teal}`}
                >
                  {grid
                    ? grid.isLive
                      ? `Live (${grid.settlementDate})`
                      : "Baseline"
                    : feedError
                    ? "Feed Error"
                    : "Connecting"}
                </a>
              </div>
              <div className="flex items-baseline justify-between">
                <span className={`font-mono text-xs ${t.textMuted}`}>
                  Period {grid?.currentPeriod ?? "35"}
                </span>
                <span className={`font-mono text-2xl sm:text-3xl font-semibold ${t.textPrimary}`}>
                  {grid ? `£${grid.currentPrice.toFixed(2)}` : "0.00"}
                  <span className={`text-xs font-normal ${t.textMuted}`}>
                    {" "}
                    /MWh
                  </span>
                </span>
              </div>
              <p className={`font-mono text-[11px] pt-1 border-t ${t.border} ${t.textMuted}`}>
                Marginal unit:{" "}
                <strong className={t.textSecondary}>
                  {analytics.marginalSetter}
                </strong>
              </p>
            </div>
          </div>

          {/* Clean Broadsheet Underline Tabs */}
          <nav
            role="tablist"
            aria-label="Market sections"
            className="flex flex-wrap items-center gap-6 sm:gap-10 -mb-px"
          >
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`pb-3.5 border-b-2 transition-colors flex items-baseline gap-2.5 ${
                    active
                      ? `${t.tealBorder} ${t.textPrimary}`
                      : `border-transparent ${t.textMuted} hover:opacity-85`
                  }`}
                >
                  <span className={`font-mono text-[11px] ${active ? t.teal : t.textMuted}`}>
                    {tab.num}
                  </span>
                  <span className="font-serif text-base sm:text-lg">
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>
      </section>

      {/* Main Workspace */}
      <main className="max-w-6xl mx-auto px-6 py-10 space-y-12">
        {activeTab === "market" && (
          <div className="space-y-10">
            {/* 4-Column Hairline Benchmark Strip */}
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-y ${t.border} ${t.divideX} lg:divide-x`}
            >
              <div className="py-4 lg:pr-6 space-y-1">
                <p className={`font-mono text-[10px] uppercase tracking-wider ${t.textMuted}`}>
                  Baseload vs. Peak Mean
                </p>
                <p className={`font-mono text-xl font-semibold ${t.textPrimary}`}>
                  £{analytics.baseloadAvg.toFixed(2)}
                  <span className={`text-xs font-normal ${t.textMuted}`}>
                    {" "}
                    / £{analytics.peakloadAvg.toFixed(2)}
                  </span>
                </p>
                <p className={`text-xs leading-relaxed ${t.textMuted}`}>
                  24h baseload average against daytime peak (07:00 to 19:00 UTC).
                </p>
              </div>

              <div className="py-4 lg:px-6 space-y-1">
                <p className={`font-mono text-[10px] uppercase tracking-wider ${t.textMuted}`}>
                  Intraday Arbitrage Spread
                </p>
                <p className={`font-mono text-xl font-semibold ${t.textPrimary}`}>
                  £{analytics.spread.toFixed(2)}
                  <span className={`text-xs font-normal ${t.textMuted}`}>
                    {" "}
                    /MWh
                  </span>
                </p>
                <p className={`text-xs leading-relaxed ${t.textMuted}`}>
                  Trough £{analytics.minPoint?.price.toFixed(2) ?? "0.00"} (
                  {analytics.minPoint?.time ?? "03:00"}) to peak £
                  {analytics.maxPoint?.price.toFixed(2) ?? "0.00"} (
                  {analytics.maxPoint?.time ?? "18:00"}).
                </p>
              </div>

              <div className="py-4 lg:px-6 space-y-1">
                <p className={`font-mono text-[10px] uppercase tracking-wider ${t.textMuted}`}>
                  Grid Balance Tightness
                </p>
                <p className={`font-mono text-xl font-semibold ${t.textPrimary}`}>
                  {analytics.shortPeriodsCount} / {grid?.prices.length ?? 48}
                  <span className={`text-xs font-normal ${t.textMuted}`}>
                    {" "}
                    short
                  </span>
                </p>
                <p className={`text-xs leading-relaxed ${t.textMuted}`}>
                  Half-hours requiring upward NESO balancing actions.
                </p>
              </div>

              <div className="py-4 lg:pl-6 space-y-1">
                <p className={`font-mono text-[10px] uppercase tracking-wider ${t.textMuted}`}>
                  Metered National Output
                </p>
                <p className={`font-mono text-xl font-semibold ${t.teal}`}>
                  {grid ? `${grid.totalDemandGw} GW` : "0.00 GW"}
                </p>
                <p className={`text-xs leading-relaxed ${t.textMuted}`}>
                  Active transmission supply across GB plants and cables.
                </p>
              </div>
            </div>

            {/* Asymmetric 8 / 4 Broadsheet Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
              {/* Left 8 Columns: Clearing Curve + FT Data Points Commentary */}
              <div className={`lg:col-span-8 lg:border-r ${t.border} lg:pr-10 space-y-5`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className={`font-serif text-xl ${t.textPrimary}`}>
                      Half-Hourly Wholesale Clearing Curve (£/MWh)
                    </h2>
                    <p className={`text-xs mt-0.5 ${t.textMuted}`}>
                      Click any half-hour point to inspect price and system imbalance.
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 font-mono text-[11px]">
                    {analytics.minPoint && (
                      <button
                        type="button"
                        onClick={() => setSelectedPeriod(analytics.minPoint!.period)}
                        className={`px-2.5 py-1 rounded border transition-colors ${t.pillIdle}`}
                      >
                        Low ({analytics.minPoint.time})
                      </button>
                    )}
                    {analytics.maxPoint && (
                      <button
                        type="button"
                        onClick={() => setSelectedPeriod(analytics.maxPoint!.period)}
                        className={`px-2.5 py-1 rounded border transition-colors ${t.pillIdle}`}
                      >
                        Peak ({analytics.maxPoint.time})
                      </button>
                    )}
                    {grid && (
                      <button
                        type="button"
                        onClick={() => setSelectedPeriod(grid.currentPeriod)}
                        className={`px-2.5 py-1 rounded border transition-colors ${t.pillIdle}`}
                      >
                        Latest
                      </button>
                    )}
                  </div>
                </div>

                {inspectedPeriod && (
                  <div className={`flex flex-wrap items-center justify-between gap-4 rounded border px-4 py-2 text-xs font-mono ${t.surface}`}>
                    <span className={t.textPrimary}>
                      SP {String(inspectedPeriod.period).padStart(2, "0")} (
                      {inspectedPeriod.time} UTC)
                    </span>
                    <span className={`font-semibold ${t.teal}`}>
                      £{inspectedPeriod.price.toFixed(2)}/MWh
                    </span>
                    <span className={t.textSecondary}>
                      {inspectedPeriod.niv > 0
                        ? `System short: +${inspectedPeriod.niv} MWh`
                        : inspectedPeriod.niv < 0
                        ? `System long: ${inspectedPeriod.niv} MWh`
                        : "System balanced (0 MWh)"}
                    </span>
                  </div>
                )}

                <div className="h-76 w-full pt-1">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={grid?.prices ?? []}
                      onClick={(state) => {
                        const rawIndex = state?.activeTooltipIndex;
                        const idx =
                          typeof rawIndex === "number"
                            ? rawIndex
                            : Number(rawIndex);
                        if (!Number.isNaN(idx) && grid?.prices?.[idx]) {
                          setSelectedPeriod(grid.prices[idx].period);
                        }
                      }}
                    >
                      <defs>
                        <linearGradient id="ftAreaGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop
                            offset="5%"
                            stopColor={t.chartTeal}
                            stopOpacity={0.22}
                          />
                          <stop
                            offset="95%"
                            stopColor={t.chartTeal}
                            stopOpacity={0.0}
                          />
                        </linearGradient>
                      </defs>
                      <XAxis
                        dataKey="time"
                        stroke={t.gridStroke}
                        tick={{ fontSize: 11, fill: t.tickFill }}
                        interval={5}
                      />
                      <YAxis
                        stroke={t.gridStroke}
                        tick={{ fontSize: 11, fill: t.tickFill }}
                        unit="£"
                      />
                      <Tooltip
                        formatter={(value) => [
                          `£${Number(value ?? 0).toFixed(2)} /MWh`,
                          "Clearing Price",
                        ]}
                        labelFormatter={(label) => `${String(label)} UTC`}
                        contentStyle={{
                          backgroundColor: t.tooltipBg,
                          borderColor: t.tooltipBorder,
                          borderRadius: "6px",
                          color: t.tooltipText,
                          fontSize: "12px",
                          fontFamily: "var(--font-mono)",
                        }}
                      />
                      <ReferenceLine
                        y={0}
                        stroke={t.gridStroke}
                        strokeDasharray="4 4"
                      />
                      {inspectedPeriod && (
                        <ReferenceLine
                          x={inspectedPeriod.time}
                          stroke={t.chartClaret}
                          strokeWidth={1.5}
                          strokeDasharray="3 3"
                        />
                      )}
                      <Area
                        type="monotone"
                        dataKey="price"
                        stroke={t.chartTeal}
                        strokeWidth={2}
                        fill="url(#ftAreaGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                {/* FT Data Points Editorial Note */}
                <div className={`rounded-lg border p-5 space-y-2 ${t.surface}`}>
                  <div className="flex items-center justify-between">
                    <span className={`font-mono text-[10px] uppercase tracking-wider font-medium ${t.claret}`}>
                      Intraday Dispatch Assessment
                    </span>
                    <span className={`font-mono text-[10px] ${t.textMuted}`}>
                      Source: Elexon BMRS
                    </span>
                  </div>
                  <p className={`font-serif text-base sm:text-lg leading-relaxed ${t.textPrimary}`}>
                    {analytics.dispatchBrief}
                  </p>
                </div>
              </div>

              {/* Right 4 Columns: Generation Mix Stack */}
              <div className="lg:col-span-4 space-y-5">
                <div>
                  <h2 className={`font-serif text-xl ${t.textPrimary}`}>
                    Generation Outturn
                  </h2>
                  <p className={`text-xs mt-0.5 ${t.textMuted}`}>
                    Proportional share of active British supply.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="w-full h-2 rounded-full overflow-hidden flex bg-white/[0.06]">
                    <div
                      className={`${t.tealBg} transition-all duration-500`}
                      style={{ width: `${analytics.zeroCarbonShare}%` }}
                    />
                    <div
                      className={`${t.claretBg} transition-all duration-500`}
                      style={{ width: `${grid?.gasSharePct ?? 0}%` }}
                    />
                    <div
                      className="bg-slate-500 transition-all duration-500"
                      style={{ width: `${analytics.interconnectorShare}%` }}
                    />
                  </div>
                  <div className={`flex flex-wrap justify-between gap-2 font-mono text-[10px] ${t.textMuted}`}>
                    <span>Clean: {analytics.zeroCarbonShare}%</span>
                    <span>Gas: {grid?.gasSharePct ?? 0}%</span>
                    <span>Imports: {analytics.interconnectorShare}%</span>
                  </div>
                </div>

                <div className={`border-t ${t.border} ${t.divideY} divide-y`}>
                  {(grid?.generation ?? []).map((item, idx) => {
                    const barColor =
                      item.category === "zero-carbon"
                        ? t.tealBg
                        : item.category === "thermal"
                        ? t.claretBg
                        : "bg-slate-500";

                    return (
                      <div key={`${item.fuel}-${idx}`} className="py-3 space-y-1.5">
                        <div className="flex items-baseline justify-between text-xs">
                          <span className={`font-medium ${t.textPrimary}`}>
                            {item.fuel}
                          </span>
                          <span className={`font-mono ${t.textSecondary}`}>
                            {item.mw.toLocaleString()} MW ({item.sharePct}%)
                          </span>
                        </div>
                        <div className="w-full h-1 bg-white/[0.06] rounded-full overflow-hidden">
                          <div
                            className={`h-full ${barColor} rounded-full transition-all duration-500`}
                            style={{ width: `${Math.min(100, item.sharePct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className={`pt-3 border-t ${t.border}`}>
                  <button
                    type="button"
                    onClick={() => setActiveTab("simulator")}
                    className={`w-full py-2.5 px-4 rounded border font-mono text-xs font-medium text-center transition-colors ${t.pillIdle}`}
                  >
                    Open Marginal-Cost Simulator &rarr;
                  </button>
                </div>
              </div>
            </div>

            {/* Half-Hourly Settlement Ledger */}
            <div className={`border-t ${t.border} pt-10 space-y-4`}>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className={`font-serif text-xl ${t.textPrimary}`}>
                    Half-Hourly Settlement Ledger
                  </h3>
                  <p className={`text-xs mt-0.5 ${t.textMuted}`}>
                    Inspect individual 30-minute clearing periods or export the
                    full record.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                  {(
                    [
                      { id: "all", label: "All Periods" },
                      { id: "peak", label: "Peak (07:00-19:00)" },
                      { id: "cheapest", label: "Cheapest 8" },
                      { id: "short", label: "System Short" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setLedgerFilter(f.id)}
                      className={`px-3 py-1 rounded border transition-colors ${
                        ledgerFilter === f.id ? t.pillActive : t.pillIdle
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={exportCsv}
                    className={`px-3 py-1 rounded border font-medium transition-colors ${t.pillIdle}`}
                  >
                    Export CSV
                  </button>
                </div>
              </div>

              <div className={`overflow-x-auto rounded-lg border ${t.border}`}>
                <table className="w-full text-left border-collapse text-xs font-mono">
                  <thead>
                    <tr className={`border-b ${t.border} ${t.surface} ${t.textMuted}`}>
                      <th className="py-2.5 px-4 font-medium">Period</th>
                      <th className="py-2.5 px-4 font-medium">UTC Window</th>
                      <th className="py-2.5 px-4 font-medium">System Price</th>
                      <th className="py-2.5 px-4 font-medium">vs. Baseload Mean</th>
                      <th className="py-2.5 px-4 font-medium">Net Imbalance (NIV)</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${t.divideY}`}>
                    {filteredLedger.slice(0, 12).map((row) => {
                      const diff = row.price - analytics.baseloadAvg;
                      const isRowSelected = row.period === inspectedPeriod?.period;
                      return (
                        <tr
                          key={row.period}
                          onClick={() => setSelectedPeriod(row.period)}
                          className={`cursor-pointer transition-colors ${
                            isRowSelected ? t.surface : "hover:opacity-80"
                          }`}
                        >
                          <td className={`py-2.5 px-4 ${t.textPrimary}`}>
                            SP {String(row.period).padStart(2, "0")}
                          </td>
                          <td className={`py-2.5 px-4 ${t.textSecondary}`}>
                            {row.time}
                          </td>
                          <td className={`py-2.5 px-4 font-semibold ${t.textPrimary}`}>
                            £{row.price.toFixed(2)}/MWh
                          </td>
                          <td
                            className={`py-2.5 px-4 ${
                              diff > 0 ? t.claret : t.teal
                            }`}
                          >
                            {diff >= 0 ? "+" : ""}£{diff.toFixed(2)}
                          </td>
                          <td className={`py-2.5 px-4 ${t.textSecondary}`}>
                            {row.niv > 0 ? `+${row.niv}` : row.niv} MWh
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {filteredLedger.length > 12 && (
                <p className={`font-mono text-[11px] ${t.textMuted}`}>
                  Showing 12 of {filteredLedger.length} matching periods. Export CSV for the complete 48-period record.
                </p>
              )}
            </div>
          </div>
        )}

        {activeTab === "simulator" && (
          <div className="space-y-10">
            {/* Top Controls & Regime Presets */}
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div>
                <p className={`font-mono text-[11px] uppercase tracking-[0.14em] font-medium ${t.claret}`}>
                  Marginal Cost &amp; Dispatch Model
                </p>
                <h2 className={`font-serif text-3xl font-normal mt-1 ${t.textPrimary}`}>
                  Merit-Order Stack &amp; Clean Spark Spread
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={resetToLive}
                  className={`px-3 py-1.5 rounded border font-mono text-xs transition-colors ${
                    activeScenario === "live" ? t.pillActive : t.pillIdle
                  }`}
                >
                  Live Baseline
                </button>
                {SCENARIOS.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => applyScenario(sc)}
                    className={`px-3 py-1.5 rounded border font-mono text-xs transition-colors ${
                      activeScenario === sc.id ? t.pillActive : t.pillIdle
                    }`}
                  >
                    {sc.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Unified Outcome Strip */}
            <div className={`rounded-lg border p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center ${t.surface}`}>
              <div className="lg:col-span-6 space-y-1.5">
                <p className={`font-mono text-[10px] uppercase tracking-wider font-medium ${t.teal}`}>
                  Modelled Clearing Verdict
                </p>
                <p className={`font-serif text-base sm:text-lg leading-relaxed ${t.textPrimary}`}>
                  {simulation.verdict}
                </p>
              </div>

              <div className={`lg:col-span-3 lg:border-l ${t.border} lg:pl-6`}>
                <p className={`font-mono text-[10px] uppercase tracking-wider ${t.textMuted}`}>
                  Simulated Price
                </p>
                <p className={`font-mono text-2xl sm:text-3xl font-semibold mt-1 ${t.textPrimary}`}>
                  £{simulation.clearingPrice}
                  <span className={`text-xs font-normal ${t.textMuted}`}> /MWh</span>
                </p>
                <p className={`text-xs mt-1 ${t.textMuted}`}>
                  Marginal: {simulation.marginalTech}
                </p>
              </div>

              <div className={`lg:col-span-3 lg:border-l ${t.border} lg:pl-6`}>
                <p className={`font-mono text-[10px] uppercase tracking-wider ${t.textMuted}`}>
                  Clean Spark Spread
                </p>
                <p
                  className={`font-mono text-2xl sm:text-3xl font-semibold mt-1 ${
                    Number(simulation.sparkSpread) >= 0 ? t.teal : t.claret
                  }`}
                >
                  {Number(simulation.sparkSpread) >= 0 ? "+" : ""}£
                  {simulation.sparkSpread}
                  <span className={`text-xs font-normal ${t.textMuted}`}> /MWh</span>
                </p>
                <p className={`text-xs mt-1 ${t.textMuted}`}>
                  Live spot minus CCGT cost
                </p>
              </div>
            </div>

            {/* Asymmetric 5 / 7 Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
              {/* Left 5 Columns: Input Sliders & Unit Cost Ledger */}
              <div className={`lg:col-span-5 lg:border-r ${t.border} lg:pr-10 space-y-6`}>
                <div className="space-y-5">
                  <div>
                    <div className="flex justify-between text-sm">
                      <span className={`font-medium ${t.textPrimary}`}>
                        NBP Wholesale Gas
                      </span>
                      <span className={`font-mono font-semibold ${t.claret}`}>
                        {gasPricePence} p/therm
                      </span>
                    </div>
                    <p className={`text-xs mt-0.5 mb-2 ${t.textMuted}`}>
                      Consumes {simulation.thermsPerMwh} therms/MWh at{" "}
                      {Math.round(plantEfficiency * 100)}% efficiency.
                    </p>
                    <input
                      type="range"
                      min={40}
                      max={220}
                      step={2}
                      value={gasPricePence}
                      onChange={(e) => {
                        setActiveScenario("custom");
                        setGasPricePence(Number(e.target.value));
                      }}
                      className={`w-full ${t.sliderAccent}`}
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-sm">
                      <span className={`font-medium ${t.textPrimary}`}>
                        UK ETS Carbon Allowance
                      </span>
                      <span className={`font-mono font-semibold ${t.textPrimary}`}>
                        £{carbonPriceGbp} /tCO2
                      </span>
                    </div>
                    <p className={`text-xs mt-0.5 mb-2 ${t.textMuted}`}>
                      Emits {simulation.emissionsFactor} tCO2 per MWh generated.
                    </p>
                    <input
                      type="range"
                      min={15}
                      max={110}
                      step={1}
                      value={carbonPriceGbp}
                      onChange={(e) => {
                        setActiveScenario("custom");
                        setCarbonPriceGbp(Number(e.target.value));
                      }}
                      className={`w-full ${t.sliderAccent}`}
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-sm">
                      <span className={`font-medium ${t.textPrimary}`}>
                        Wind &amp; Solar Outturn
                      </span>
                      <span className={`font-mono font-semibold ${t.teal}`}>
                        {windOutputGw.toFixed(1)} GW
                      </span>
                    </div>
                    <p className={`text-xs mt-0.5 mb-2 ${t.textMuted}`}>
                      Zero-cost supply shifts gas plants right along the stack.
                    </p>
                    <input
                      type="range"
                      min={1}
                      max={22}
                      step={0.5}
                      value={windOutputGw}
                      onChange={(e) => {
                        setActiveScenario("custom");
                        setWindOutputGw(Number(e.target.value));
                      }}
                      className={`w-full ${t.sliderAccent}`}
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-sm">
                      <span className={`font-medium ${t.textPrimary}`}>
                        National Grid Demand
                      </span>
                      <span className={`font-mono font-semibold ${t.textPrimary}`}>
                        {nationalDemandGw.toFixed(1)} GW
                      </span>
                    </div>
                    <p className={`text-xs mt-0.5 mb-2 ${t.textMuted}`}>
                      Intersection with the supply stack sets the market price.
                    </p>
                    <input
                      type="range"
                      min={18}
                      max={42}
                      step={0.5}
                      value={nationalDemandGw}
                      onChange={(e) => {
                        setActiveScenario("custom");
                        setNationalDemandGw(Number(e.target.value));
                      }}
                      className={`w-full ${t.sliderAccent}`}
                    />
                  </div>

                  <div className="pt-1">
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span className={`font-medium ${t.textPrimary}`}>
                        CCGT Turbine Thermal Efficiency
                      </span>
                      <span className={`font-mono ${t.textMuted}`}>Heat Rate</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                      {[
                        { val: 0.48, label: "48% Legacy" },
                        { val: 0.5, label: "50% Base" },
                        { val: 0.55, label: "55% H-Class" },
                      ].map((opt) => (
                        <button
                          key={opt.val}
                          type="button"
                          onClick={() => setPlantEfficiency(opt.val)}
                          className={`py-2 rounded border text-center transition-colors ${
                            plantEfficiency === opt.val ? t.pillActive : t.pillIdle
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className={`border-t ${t.border} pt-5 space-y-2 text-xs`}>
                  <p className={`font-mono text-[10px] uppercase tracking-wider ${t.textMuted}`}>
                    CCGT Short-Run Marginal Cost
                  </p>
                  <div className={`flex justify-between ${t.textSecondary}`}>
                    <span>Gas Fuel Input ({Math.round(plantEfficiency * 100)}% Eff.)</span>
                    <span className="font-mono">£{simulation.fuelCostPerMwh}/MWh</span>
                  </div>
                  <div className={`flex justify-between ${t.textSecondary}`}>
                    <span>UK ETS Carbon Compliance</span>
                    <span className="font-mono">£{simulation.carbonCostPerMwh}/MWh</span>
                  </div>
                  <div className={`flex justify-between ${t.textSecondary}`}>
                    <span>Variable O&amp;M (DESNZ Benchmark)</span>
                    <span className="font-mono">£2.50/MWh</span>
                  </div>
                  <div className={`flex justify-between pt-2 border-t ${t.border} font-semibold text-sm ${t.textPrimary}`}>
                    <span>Thermal Break-Even</span>
                    <span className={`font-mono ${t.claret}`}>
                      £{simulation.gasMarginalCost}/MWh
                    </span>
                  </div>
                </div>
              </div>

              {/* Right 7 Columns: Stepped Supply Curve & Battery Arbitrage */}
              <div className="lg:col-span-7 space-y-8">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className={`font-serif text-lg ${t.textPrimary}`}>
                      GB Merit-Order Supply Curve (£/MWh vs. Cumulative GW)
                    </h3>
                    <span className={`font-mono text-[11px] font-medium ${t.claret}`}>
                      Load = {nationalDemandGw.toFixed(1)} GW
                    </span>
                  </div>

                  <div className="h-76 w-full pt-1">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={simulation.curvePoints}>
                        <XAxis
                          type="number"
                          dataKey="gw"
                          domain={[0, 46]}
                          unit=" GW"
                          stroke={t.gridStroke}
                          tick={{ fontSize: 11, fill: t.tickFill }}
                        />
                        <YAxis
                          domain={[-20, 190]}
                          unit="£"
                          stroke={t.gridStroke}
                          tick={{ fontSize: 11, fill: t.tickFill }}
                        />
                        <Tooltip
                          formatter={(value, _name, item) => {
                            const payload = item?.payload as
                              | { tech?: string }
                              | undefined;
                            return [
                              `£${Number(value ?? 0).toFixed(2)} /MWh`,
                              payload?.tech ?? "Marginal Cost",
                            ];
                          }}
                          labelFormatter={(gw) =>
                            `Cumulative stack: ${String(gw)} GW`
                          }
                          contentStyle={{
                            backgroundColor: t.tooltipBg,
                            borderColor: t.tooltipBorder,
                            borderRadius: "6px",
                            color: t.tooltipText,
                            fontSize: "12px",
                            fontFamily: "var(--font-mono)",
                          }}
                        />
                        <ReferenceLine
                          x={nationalDemandGw}
                          stroke={t.chartClaret}
                          strokeWidth={1.75}
                          strokeDasharray="4 4"
                        />
                        <Line
                          type="stepAfter"
                          dataKey="cost"
                          stroke={t.chartTeal}
                          strokeWidth={2.25}
                          dot={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Battery Arbitrage Module */}
                <div className={`rounded-lg border p-5 space-y-4 ${t.surface}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className={`font-mono text-[10px] uppercase tracking-wider font-medium ${t.teal}`}>
                        Grid Storage Arbitrage Calculator
                      </p>
                      <h4 className={`font-serif text-lg mt-0.5 ${t.textPrimary}`}>
                        Monetising Today&apos;s £{simulation.chargePrice} to £
                        {simulation.dischargePrice}/MWh Spread
                      </h4>
                    </div>
                    <div className="text-right font-mono">
                      <p className={`text-lg font-semibold ${t.textPrimary}`}>
                        £{Number(simulation.dailyArbitrageGbp).toLocaleString()}
                        /day
                      </p>
                      <p className={`text-[11px] ${t.textMuted}`}>
                        ~£{simulation.annualisedArbitrageK}k / yr gross
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 text-xs">
                    <div>
                      <div className="flex justify-between mb-1">
                        <span className={t.textSecondary}>Asset Power</span>
                        <span className="font-mono">{batteryMw} MW</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={200}
                        step={10}
                        value={batteryMw}
                        onChange={(e) => setBatteryMw(Number(e.target.value))}
                        className={`w-full ${t.sliderAccent}`}
                      />
                    </div>
                    <div>
                      <div className="flex justify-between mb-1">
                        <span className={t.textSecondary}>Duration</span>
                        <span className="font-mono">{batteryHours} hrs</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={4}
                        step={1}
                        value={batteryHours}
                        onChange={(e) => setBatteryHours(Number(e.target.value))}
                        className={`w-full ${t.sliderAccent}`}
                      />
                    </div>
                    <div>
                      <div className="flex justify-between mb-1">
                        <span className={t.textSecondary}>Round-Trip Eff.</span>
                        <span className="font-mono">
                          {Math.round(roundTripEff * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.75}
                        max={0.92}
                        step={0.01}
                        value={roundTripEff}
                        onChange={(e) => setRoundTripEff(Number(e.target.value))}
                        className={`w-full ${t.sliderAccent}`}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "architecture" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            <article className="lg:col-span-7 space-y-8">
              <div className="space-y-4">
                <p className={`font-mono text-[11px] uppercase tracking-[0.14em] font-medium ${t.claret}`}>
                  Market Design &amp; Economics
                </p>
                <h2 className={`font-serif text-3xl font-normal leading-tight ${t.textPrimary}`}>
                  Why expanding wind capacity does not immediately decouple
                  electricity from gas
                </h2>
                <p className={`text-sm sm:text-base leading-relaxed ${t.textSecondary}`}>
                  Great Britain settles wholesale power across 48 half-hour
                  trading windows every day. Generators submit offers reflecting
                  the short-run marginal cost of producing one additional
                  megawatt-hour: near zero for wind, solar, and nuclear fleets,
                  and the combined expense of natural gas plus UK Emissions
                  Trading Scheme permits for thermal plants.
                </p>
                <p className={`text-sm sm:text-base leading-relaxed ${t.textSecondary}`}>
                  The system operator stacks these bids from cheapest to dearest
                  until cumulative supply satisfies national demand. Under
                  marginal clearing rules, every dispatched generator receives
                  the offer price of the final megawatt needed to balance the
                  network. As long as a single gas turbine sits on the margin,
                  low-carbon generators capture substantial inframarginal rents
                  while wholesale bills remain exposed to international gas
                  markets.
                </p>
              </div>

              <div className={`space-y-4 border-t ${t.border} pt-8`}>
                <h3 className={`font-serif text-2xl font-normal ${t.textPrimary}`}>
                  Transmission bottlenecks and sub-zero clearing prices
                </h3>
                <p className={`text-sm sm:text-base leading-relaxed ${t.textSecondary}`}>
                  When high wind speeds coincide with subdued overnight demand,
                  or when north-south transmission circuits between Scotland and
                  England reach thermal limits, available supply outstrips
                  absorptive capacity. Older wind farms backed by Renewable
                  Obligation Certificates earn a subsidy per megawatt-hour
                  generated, giving them an economic incentive to bid below
                  £0/MWh rather than curtail output. Grid-scale batteries and
                  flexible industrial loads are effectively paid to clear the
                  surplus.
                </p>
              </div>

              <div className={`space-y-4 border-t ${t.border} pt-8`}>
                <h3 className={`font-serif text-2xl font-normal ${t.textPrimary}`}>
                  The Clean Spark Spread as a thermal dispatch signal
                </h3>
                <p className={`text-sm sm:text-base leading-relaxed ${t.textSecondary}`}>
                  The Clean Spark Spread measures the gross operating margin of
                  a gas-fired power station: wholesale electricity revenue minus
                  fuel input costs and carbon compliance liabilities. When high
                  renewable generation depresses wholesale electricity below a
                  plant&apos;s marginal cost, the spread turns negative,
                  signalling thermal operators to cycle down until evening load
                  restores profitability.
                </p>
              </div>

              <div className={`border-t ${t.border} pt-8 space-y-3`}>
                <p className={`font-mono text-[11px] uppercase tracking-wider ${t.textMuted}`}>
                  Primary Telemetry &amp; Regulatory Benchmarks
                </p>
                <ul className={`border-t ${t.border} ${t.divideY} divide-y`}>
                  {PRIMARY_SOURCES.map((src) => (
                    <li key={src.title} className="py-3.5 text-xs">
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className={`font-medium underline underline-offset-4 ${t.teal}`}
                      >
                        {src.title}
                      </a>
                      <p className={`mt-1 ${t.textSecondary}`}>{src.detail}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </article>

            <aside className={`lg:col-span-5 lg:border-l ${t.border} lg:pl-10 space-y-6`}>
              <div className="space-y-3">
                <p className={`font-mono text-[11px] uppercase tracking-wider ${t.textMuted}`}>
                  Methodology &amp; Author
                </p>
                <h3 className={`font-serif text-2xl ${t.textPrimary}`}>
                  Akira Nakajima Mizrahi
                </h3>
                <p className={`text-sm leading-relaxed ${t.textSecondary}`}>
                  First-year BSc Economics at University College London. Focused
                  on wholesale power market design, commodity spreads, and
                  corporate financial risk.
                </p>
              </div>

              <div className={`rounded-lg border p-5 space-y-3 ${t.surface}`}>
                <p className={`font-mono text-[10px] uppercase tracking-wider ${t.textMuted}`}>
                  Model Parameters
                </p>
                <ul className={`space-y-2 text-xs font-mono ${t.textSecondary}`}>
                  <li>Gas conversion: 34.1214 therms / MWh (thermal)</li>
                  <li>Gas emissions factor: 0.1839 tCO2 / MWh (thermal)</li>
                  <li>Variable O&amp;M: £2.50 / MWh (DESNZ CCGT benchmark)</li>
                  <li>Telemetry cadence: 30-min settlement / 5-min outturn</li>
                </ul>
              </div>

              <div className={`border-t ${t.border} pt-6 space-y-3`}>
                <p className={`font-mono text-[11px] uppercase tracking-wider ${t.textMuted}`}>
                  External Links
                </p>
                <div className="flex flex-wrap gap-3 text-xs font-mono">
                  <a
                    href="https://www.linkedin.com/in/akira-nakajima-mizrahi/"
                    target="_blank"
                    rel="noreferrer"
                    className={`px-4 py-2 rounded border font-medium transition-colors ${t.pillActive}`}
                  >
                    LinkedIn
                  </a>
                  <a
                    href="https://github.com/kiwianm-max"
                    target="_blank"
                    rel="noreferrer"
                    className={`px-4 py-2 rounded border transition-colors ${t.pillIdle}`}
                  >
                    GitHub
                  </a>
                  <a
                    href="https://bmrs.elexon.co.uk/api-documentation"
                    target="_blank"
                    rel="noreferrer"
                    className={`px-4 py-2 rounded border transition-colors ${t.pillIdle}`}
                  >
                    Elexon BMRS API
                  </a>
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}