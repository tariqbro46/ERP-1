import React, { useState, useMemo, useRef, useEffect } from 'react';
import { HelpCircle, Calendar, CheckSquare, Square, Sun, Moon } from 'lucide-react';
import { cn, getFirestoreDailyResetWindow } from '../lib/utils';
import { useLanguage } from '../contexts/LanguageContext';

interface FirebaseUsageChartProps {
  reads: number;
  writes: number;
  deletes: number;
  quotaLimit?: number;
  isFounder?: boolean;
  quotaHourly?: Record<string, { reads?: number; writes?: number; deletes?: number }>;
}

export function FirebaseUsageChart({
  reads = 0,
  writes = 0,
  deletes = 0,
  quotaLimit = 20000,
  isFounder = false,
  quotaHourly
}: FirebaseUsageChartProps) {
  // Toggle visibility of each metric line on the chart
  const [showReads, setShowReads] = useState(true);
  const [showWrites, setShowWrites] = useState(true);
  const [showDeletes, setShowDeletes] = useState(true);

  // Active tracked point index across the whole graph area (defaults to current time point)
  const [hoveredPointIndex, setHoveredPointIndex] = useState<number | null>(null);

  // DEFAULT THEME: LIGHT MODE as explicitly requested by user
  const [chartTheme, setChartTheme] = useState<'dark' | 'light'>('light');

  const { t, language } = useLanguage();
  const isDark = chartTheme === 'dark';
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => {
      setNowTick(Date.now());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  // Calculate DST-aware BST (Asia/Dhaka, UTC+6) cycle details aligned with Firestore daily reset
  const bstCycleInfo = useMemo(() => {
    const now = new Date(nowTick);
    const resetWindow = getFirestoreDailyResetWindow(now);
    const bstTimeLabel = language === 'bn' ? resetWindow.bstTimeLabelBn : resetWindow.bstTimeLabelEn;
    const labels =
      language === 'bn'
        ? resetWindow.isPdt
          ? ['১৩:০০', '১৫:০০', '১৭:০০', '১৯:০০', '২১:০০', '২৩:০০', '০১:০০', '০৩:০০', '০৫:০০', '০৭:০০', '০৯:০০', '১১:০০']
          : ['১৪:০০', '১৬:০০', '১৮:০০', '২০:০০', '২২:০০', '০০:০০', '০২:০০', '০৪:০০', '০৬:০০', '০৮:০০', '১০:০০', '১২:০০']
        : resetWindow.isPdt
          ? ['1 PM', '3 PM', '5 PM', '7 PM', '9 PM', '11 PM', '1 AM', '3 AM', '5 AM', '7 AM', '9 AM', '11 AM']
          : ['2 PM', '4 PM', '6 PM', '8 PM', '10 PM', '12 AM', '2 AM', '4 AM', '6 AM', '8 AM', '10 AM', '12 PM'];

    try {
      const elapsedMs = Math.max(0, now.getTime() - resetWindow.mostRecentReset.getTime());
      const currentSlotIdx = Math.min(11, Math.max(0, Math.floor(elapsedMs / (2 * 60 * 60 * 1000))));
      const locale = language === 'bn' ? 'bn-BD' : 'en-US';
      const m1 = resetWindow.mostRecentReset.toLocaleDateString(locale, {
        timeZone: 'Asia/Dhaka',
        month: 'short',
        day: 'numeric',
      });
      const m2 = resetWindow.nextReset.toLocaleDateString(locale, {
        timeZone: 'Asia/Dhaka',
        month: 'short',
        day: 'numeric',
      });
      const dateRangeStr = `${m1} - ${m2} (BST)`;

      return {
        currentSlotIdx,
        mostRecentResetMs: resetWindow.mostRecentReset.getTime(),
        dateRangeStr,
        timeLabels: labels,
        bstTimeLabel,
      };
    } catch {
      return {
        currentSlotIdx: 0,
        mostRecentResetMs: resetWindow.mostRecentReset.getTime(),
        dateRangeStr: 'BST',
        timeLabels: labels,
        bstTimeLabel,
      };
    }
  }, [nowTick, language]);

  const { currentSlotIdx, mostRecentResetMs, dateRangeStr, timeLabels, bstTimeLabel } = bstCycleInfo;

  // Format numbers to clean metric format (e.g. 28K, 1.8K, 219)
  const formatMetricVal = (num: number) => {
    if (num >= 1000) {
      const k = num / 1000;
      return k >= 10 ? `${Math.round(k)}K` : `${k.toFixed(1)}K`;
    }
    return String(num);
  };

  // Time intervals for tooltips aligned with active daily reset cycle
  const getTimeInterval = (idx: number) => {
    const start = timeLabels[idx];
    const end = idx === timeLabels.length - 1 ? timeLabels[0] : timeLabels[idx + 1];
    return `${start} - ${end}`;
  };

  // Resolve exact calendar date in Asia/Dhaka for a given 2-hour slot
  const getSlotDateStr = (idx: number) => {
    const d = new Date(mostRecentResetMs + idx * 2 * 60 * 60 * 1000);
    return d.toLocaleDateString(language === 'bn' ? 'bn-BD' : 'en-US', {
      timeZone: 'Asia/Dhaka',
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  // Generate REAL cumulative progression curve with flat lines for inactive hours
  const pointsData = useMemo(() => {
    const data: { 
      label: string; 
      interval: string; 
      slotDateStr: string;
      reads: number; 
      writes: number; 
      deletes: number; 
      intervalReads: number;
      intervalWrites: number;
      intervalDeletes: number;
      hasPassed: boolean 
    }[] = [];
    
    // Check if any slot has recorded data
    let totalHourlyRecorded = 0;
    for (let i = 0; i < timeLabels.length; i++) {
      const slot = quotaHourly?.[`slot_${i}`];
      if (slot) {
        totalHourlyRecorded += Number(slot.reads || 0) + Number(slot.writes || 0) + Number(slot.deletes || 0);
      }
    }

    const hasRecordedHourly = totalHourlyRecorded > 0;

    let runningReads = 0;
    let runningWrites = 0;
    let runningDeletes = 0;

    for (let i = 0; i < timeLabels.length; i++) {
      const hasPassed = i <= currentSlotIdx;
      let intervalR = 0;
      let intervalW = 0;
      let intervalD = 0;

      if (hasPassed) {
        if (hasRecordedHourly) {
          const slot = quotaHourly?.[`slot_${i}`];
          intervalR = Number(slot?.reads || 0);
          intervalW = Number(slot?.writes || 0);
          intervalD = Number(slot?.deletes || 0);

          runningReads += intervalR;
          runningWrites += intervalW;
          runningDeletes += intervalD;

          // If at currentSlotIdx, ensure running cumulative matches live totals
          if (i === currentSlotIdx) {
            if (reads > runningReads) {
              intervalR += (reads - runningReads);
              runningReads = reads;
            }
            if (writes > runningWrites) {
              intervalW += (writes - runningWrites);
              runningWrites = writes;
            }
            if (deletes > runningDeletes) {
              intervalD += (deletes - runningDeletes);
              runningDeletes = deletes;
            }
          }
        } else {
          // Legacy fallback: past hours stay flat at 0, stepping up at currentSlotIdx
          if (i === currentSlotIdx) {
            intervalR = reads;
            intervalW = writes;
            intervalD = deletes;
            runningReads = reads;
            runningWrites = writes;
            runningDeletes = deletes;
          }
        }
      }

      data.push({
        label: timeLabels[i],
        interval: getTimeInterval(i),
        slotDateStr: getSlotDateStr(i),
        reads: runningReads,
        writes: runningWrites,
        deletes: runningDeletes,
        intervalReads: intervalR,
        intervalWrites: intervalW,
        intervalDeletes: intervalD,
        hasPassed
      });
    }

    return data;
  }, [reads, writes, deletes, currentSlotIdx, quotaHourly, mostRecentResetMs, timeLabels, language]);

  // Determine Y-axis max scale ceiling
  const yMax = useMemo(() => {
    const activeValues: number[] = [];
    if (showReads) activeValues.push(reads);
    if (showWrites) activeValues.push(writes);
    if (showDeletes) activeValues.push(deletes);
    const maxVal = Math.max(...activeValues, 500);

    if (maxVal <= 1000) return 1000;
    if (maxVal <= 5000) return 5000;
    if (maxVal <= 10000) return 10000;
    if (maxVal <= 20000) return 20000;
    if (maxVal <= 30000) return 30000;
    if (maxVal <= 50000) return 50000;
    return Math.ceil(maxVal / 10000) * 10000;
  }, [reads, writes, deletes, showReads, showWrites, showDeletes]);

  // Y-axis tick intervals
  const yTicks = [yMax, Math.round(yMax * 0.75), Math.round(yMax * 0.5), Math.round(yMax * 0.25), 0];

  // SVG Chart Geometry
  const svgWidth = 680;
  const svgHeight = 230;
  const paddingLeft = 45;
  const paddingRight = 20;
  const paddingTop = 25;
  const paddingBottom = 40;

  const chartInnerWidth = svgWidth - paddingLeft - paddingRight;
  const chartInnerHeight = svgHeight - paddingTop - paddingBottom;

  // Coordinate conversion
  const getX = (index: number) => {
    return paddingLeft + (index / (timeLabels.length - 1)) * chartInnerWidth;
  };

  const getY = (value: number) => {
    const clamped = Math.min(yMax, Math.max(0, value));
    return paddingTop + chartInnerHeight - (clamped / yMax) * chartInnerHeight;
  };

  // Build SVG path strings
  const buildPath = (metric: 'reads' | 'writes' | 'deletes') => {
    const visiblePoints = pointsData.filter(p => p.hasPassed);
    if (visiblePoints.length === 0) return '';

    return visiblePoints.reduce((acc, point, idx) => {
      const x = getX(idx);
      const y = getY(point[metric]);
      return idx === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
    }, '');
  };

  // Smooth mouse movement tracking across the entire graph area
  const handleGraphMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!chartContainerRef.current) return;
    const rect = chartContainerRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    
    // Convert mouseX to SVG coordinate space
    const svgX = (mouseX / rect.width) * svgWidth;

    // Find closest index among time points
    let closestIdx = 0;
    let minDiff = Infinity;
    for (let i = 0; i < timeLabels.length; i++) {
      const ptX = getX(i);
      const diff = Math.abs(svgX - ptX);
      if (diff < minDiff) {
        minDiff = diff;
        closestIdx = i;
      }
    }

    setHoveredPointIndex(closestIdx);
  };

  const handleGraphMouseLeave = () => {
    setHoveredPointIndex(null);
  };

  // Active point for tooltip and tracking line
  const activePt = hoveredPointIndex !== null ? pointsData[hoveredPointIndex] : null;

  return (
    <div className={cn(
      "rounded-2xl border p-5 shadow-lg select-none transition-colors duration-200",
      isDark 
        ? "bg-[#181d24] border-slate-800 text-slate-100" 
        : "bg-white border-slate-200 text-slate-900 shadow-sm"
    )}>
      {/* Top Header */}
      <div className={cn(
        "flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b",
        isDark ? "border-slate-800/80" : "border-slate-100"
      )}>
        <div>
          <div className="flex items-center gap-2">
            <h3 className={cn(
              "text-sm font-bold tracking-tight",
              isDark ? "text-slate-100" : "text-slate-900"
            )}>
              {t('quotaChart.title')}
            </h3>
            <span 
              className={cn(
                "cursor-pointer transition-colors",
                isDark ? "text-slate-400 hover:text-slate-200" : "text-slate-400 hover:text-slate-600"
              )}
              title={t('quotaChart.helpTooltip')}
            >
              <HelpCircle className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className={cn(
            "text-[11px] mt-1 max-w-xl leading-relaxed",
            isDark ? "text-slate-400" : "text-slate-500"
          )}>
            {t('quotaChart.subtitle', { time: bstTimeLabel })}
          </p>
        </div>

        {/* Right Controls: Period Selector Badge & Dark/Light Mode Toggle */}
        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          {/* Period Badge */}
          <div className={cn(
            "flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border",
            isDark 
              ? "bg-slate-900/90 border-slate-700/80 text-slate-300" 
              : "bg-slate-50 border-slate-200 text-slate-700"
          )}>
            <Calendar className={cn("w-3.5 h-3.5", isDark ? "text-slate-400" : "text-slate-500")} />
            <span>{t('quotaChart.cycleLabel')}</span>
            <span className={cn("font-semibold", isDark ? "text-slate-100" : "text-slate-900")}>{dateRangeStr}</span>
          </div>

          {/* Theme Toggle Button */}
          <button
            type="button"
            onClick={() => setChartTheme(isDark ? 'light' : 'dark')}
            title={isDark ? t('quotaChart.switchToLight') : t('quotaChart.switchToDark')}
            className={cn(
              "flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer",
              isDark 
                ? "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300" 
                : "bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700"
            )}
          >
            {isDark ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden sm:inline text-[11px]">{t('quotaChart.lightMode')}</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-indigo-500" />
                <span className="hidden sm:inline text-[11px]">{t('quotaChart.darkMode')}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Graph Grid (Left Legend / Right Graph) */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 pt-4 items-center">
        {/* Left Column: Interactive Checkbox Legends (Exact Firebase Style & Names) */}
        <div className={cn(
          "md:col-span-3 space-y-4 pr-2 border-b md:border-b-0 md:border-r pb-4 md:pb-0",
          isDark ? "border-slate-800/80" : "border-slate-100"
        )}>
          {/* Reads Metric Toggle */}
          <button
            type="button"
            onClick={() => setShowReads(!showReads)}
            className="flex items-start gap-3 w-full text-left group transition-opacity hover:opacity-100 cursor-pointer"
          >
            <div className="pt-0.5">
              {showReads ? (
                <div className="w-4 h-4 rounded bg-[#4285F4] text-white flex items-center justify-center shadow-xs">
                  <CheckSquare className="w-3.5 h-3.5" />
                </div>
              ) : (
                <Square className={cn("w-4 h-4", isDark ? "text-slate-500" : "text-slate-400")} />
              )}
            </div>
            <div>
              <div className={cn(
                "text-xs font-medium transition-colors",
                isDark ? "text-slate-300 group-hover:text-slate-100" : "text-slate-700 group-hover:text-slate-900"
              )}>
                {t('quotaDash.reads')}
              </div>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-xl font-bold font-mono text-[#4285F4]">
                  {formatMetricVal(reads)}
                </span>
                <span className={cn("text-[11px] font-mono", isDark ? "text-slate-400" : "text-slate-500")}>{t('quotaChart.totalUnit')}</span>
              </div>
            </div>
          </button>

          {/* Writes Metric Toggle */}
          <button
            type="button"
            onClick={() => setShowWrites(!showWrites)}
            className="flex items-start gap-3 w-full text-left group transition-opacity hover:opacity-100 cursor-pointer"
          >
            <div className="pt-0.5">
              {showWrites ? (
                <div className="w-4 h-4 rounded bg-[#f59e0b] text-white flex items-center justify-center shadow-xs">
                  <CheckSquare className="w-3.5 h-3.5" />
                </div>
              ) : (
                <Square className={cn("w-4 h-4", isDark ? "text-slate-500" : "text-slate-400")} />
              )}
            </div>
            <div>
              <div className={cn(
                "text-xs font-medium flex items-center gap-1.5 transition-colors",
                isDark ? "text-slate-300 group-hover:text-slate-100" : "text-slate-700 group-hover:text-slate-900"
              )}>
                <span>{t('quotaDash.writes')}</span>
                <HelpCircle className={cn("w-3 h-3", isDark ? "text-slate-500" : "text-slate-400")} />
              </div>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-xl font-bold font-mono text-[#f59e0b]">
                  {formatMetricVal(writes)}
                </span>
                <span className={cn("text-[11px] font-mono", isDark ? "text-slate-400" : "text-slate-500")}>{t('quotaChart.totalUnit')}</span>
              </div>
            </div>
          </button>

          {/* Deletes Metric Toggle */}
          <button
            type="button"
            onClick={() => setShowDeletes(!showDeletes)}
            className="flex items-start gap-3 w-full text-left group transition-opacity hover:opacity-100 cursor-pointer"
          >
            <div className="pt-0.5">
              {showDeletes ? (
                <div className="w-4 h-4 rounded bg-[#f43f5e] text-white flex items-center justify-center shadow-xs">
                  <CheckSquare className="w-3.5 h-3.5" />
                </div>
              ) : (
                <Square className={cn("w-4 h-4", isDark ? "text-slate-500" : "text-slate-400")} />
              )}
            </div>
            <div>
              <div className={cn(
                "text-xs font-medium transition-colors",
                isDark ? "text-slate-300 group-hover:text-slate-100" : "text-slate-700 group-hover:text-slate-900"
              )}>
                {t('quotaDash.deletes')}
              </div>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-xl font-bold font-mono text-[#f43f5e]">
                  {formatMetricVal(deletes)}
                </span>
                <span className={cn("text-[11px] font-mono", isDark ? "text-slate-400" : "text-slate-500")}>{t('quotaChart.totalUnit')}</span>
              </div>
            </div>
          </button>
        </div>

        {/* Right Column: Full-Area Interactive Chart Canvas with Smooth Mouse Tracking */}
        <div 
          ref={chartContainerRef}
          onMouseMove={handleGraphMouseMove}
          onMouseLeave={handleGraphMouseLeave}
          className="md:col-span-9 relative w-full overflow-visible select-none cursor-crosshair py-2"
        >
          <div className="w-full relative">
            <svg 
              viewBox={`0 0 ${svgWidth} ${svgHeight}`} 
              className="w-full h-auto overflow-visible font-mono"
            >
              {/* Horizontal Grid Lines & Y-Axis Labels */}
              {yTicks.map((tickVal, i) => {
                const y = getY(tickVal);
                return (
                  <g key={i}>
                    <line
                      x1={paddingLeft}
                      y1={y}
                      x2={svgWidth - paddingRight}
                      y2={y}
                      stroke={isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.07)"}
                      strokeDasharray={tickVal === 0 ? "none" : "2 2"}
                      strokeWidth="1"
                    />
                    <text
                      x={paddingLeft - 8}
                      y={y + 4}
                      textAnchor="end"
                      fill={isDark ? "#94a3b8" : "#64748b"}
                      fontSize="10"
                    >
                      {formatMetricVal(tickVal)}
                    </text>
                  </g>
                );
              })}

              {/* X-Axis Vertical Hour Marker Lines & Labels */}
              {timeLabels.map((label, idx) => {
                const x = getX(idx);
                return (
                  <g key={label}>
                    <line
                      x1={x}
                      y1={paddingTop + chartInnerHeight}
                      x2={x}
                      y2={paddingTop + chartInnerHeight + 5}
                      stroke={isDark ? "rgba(255, 255, 255, 0.15)" : "rgba(0, 0, 0, 0.15)"}
                      strokeWidth="1"
                    />
                    <text
                      x={x}
                      y={paddingTop + chartInnerHeight + 18}
                      textAnchor="middle"
                      fill={isDark ? "#94a3b8" : "#64748b"}
                      fontSize="9"
                    >
                      {label}
                    </text>
                  </g>
                );
              })}

              {/* Vertical Crosshair Tracking Guide Line */}
              {hoveredPointIndex !== null && (
                <line
                  x1={getX(hoveredPointIndex)}
                  y1={paddingTop}
                  x2={getX(hoveredPointIndex)}
                  y2={paddingTop + chartInnerHeight}
                  stroke={isDark ? "rgba(255, 255, 255, 0.35)" : "rgba(0, 0, 0, 0.3)"}
                  strokeDasharray="3 3"
                  strokeWidth="1.5"
                />
              )}

              {/* Curve: Reads Line (Blue #4285F4) */}
              {showReads && (
                <>
                  <path
                    d={buildPath('reads')}
                    fill="none"
                    stroke="#4285F4"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {pointsData.filter(p => p.hasPassed).map((pt, idx) => (
                    <circle
                      key={`r-${idx}`}
                      cx={getX(idx)}
                      cy={getY(pt.reads)}
                      r={hoveredPointIndex === idx ? "5.5" : "3.5"}
                      fill="#4285F4"
                      stroke="#ffffff"
                      strokeWidth={hoveredPointIndex === idx ? "2" : "1.5"}
                      className="transition-all duration-150"
                    />
                  ))}
                </>
              )}

              {/* Curve: Writes Line (Orange #f59e0b) */}
              {showWrites && (
                <>
                  <path
                    d={buildPath('writes')}
                    fill="none"
                    stroke="#f59e0b"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {pointsData.filter(p => p.hasPassed).map((pt, idx) => (
                    <circle
                      key={`w-${idx}`}
                      cx={getX(idx)}
                      cy={getY(pt.writes)}
                      r={hoveredPointIndex === idx ? "5" : "3"}
                      fill="#f59e0b"
                      stroke="#ffffff"
                      strokeWidth={hoveredPointIndex === idx ? "2" : "1.5"}
                      className="transition-all duration-150"
                    />
                  ))}
                </>
              )}

              {/* Curve: Deletes Line (Rose #f43f5e) */}
              {showDeletes && (
                <>
                  <path
                    d={buildPath('deletes')}
                    fill="none"
                    stroke="#f43f5e"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {pointsData.filter(p => p.hasPassed).map((pt, idx) => (
                    <circle
                      key={`d-${idx}`}
                      cx={getX(idx)}
                      cy={getY(pt.deletes)}
                      r={hoveredPointIndex === idx ? "5" : "3"}
                      fill="#f43f5e"
                      stroke="#ffffff"
                      strokeWidth={hoveredPointIndex === idx ? "2" : "1.5"}
                      className="transition-all duration-150"
                    />
                  ))}
                </>
              )}
            </svg>

            {/* Bottom Centered Axis Label */}
            <div className={cn(
              "text-center text-[10px] mt-2 font-mono",
              isDark ? "text-slate-400" : "text-slate-500"
            )}>
              {t('quotaChart.axisCumulative')}
            </div>

            {/* Firebase-Style Floating Interactive Tooltip (Positioned inside chart boundaries with zero clipping) */}
            {activePt && hoveredPointIndex !== null && (
              <div 
                className={cn(
                  "absolute pointer-events-none p-3.5 rounded-xl shadow-2xl text-xs space-y-2 border transition-all duration-75 z-30 min-w-[190px]",
                  isDark 
                    ? "bg-[#1e232a]/95 border-slate-700 text-slate-100 shadow-black/60" 
                    : "bg-white/98 border-slate-200/90 text-slate-900 shadow-slate-300/60"
                )}
                style={{
                  top: '12px',
                  // If on the right half, anchor to the left of crosshair line; otherwise anchor to the right
                  ...(hoveredPointIndex > 6
                    ? { right: `calc(${100 - (getX(hoveredPointIndex) / svgWidth) * 100}% + 14px)` }
                    : { left: `calc(${(getX(hoveredPointIndex) / svgWidth) * 100}% + 14px)` }
                  )
                }}
              >
                {/* Header: Date and 2-Hour Time Interval */}
                <div className={cn(
                  "border-b pb-2",
                  isDark ? "border-slate-800" : "border-slate-100"
                )}>
                  <div className={cn(
                    "text-[10px] font-medium",
                    isDark ? "text-slate-400" : "text-slate-500"
                  )}>
                    {activePt.slotDateStr}
                  </div>
                  <div className={cn(
                    "text-xs font-bold mt-0.5",
                    isDark ? "text-white" : "text-slate-900"
                  )}>
                    {activePt.interval} (BST)
                  </div>
                </div>

                {/* Metric breakdown items matching Firebase format with flat-line & real usage indicators */}
                <div className="space-y-2 pt-0.5">
                  {showReads && (
                    <div>
                      <div className="flex items-center justify-between text-xs text-[#4285F4] font-semibold gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-[#4285F4] inline-block" />
                          <span>{t('quotaDash.reads')}</span>
                        </div>
                        {activePt.intervalReads > 0 ? (
                          <span className="text-[10px] font-mono font-medium text-blue-600 dark:text-blue-400 bg-blue-500/10 px-1.5 py-0.5 rounded border border-blue-500/20">
                            {t('quotaChart.inPeriod', { count: activePt.intervalReads.toLocaleString() })}
                          </span>
                        ) : (
                          <span className={cn("text-[10px] font-mono", isDark ? "text-slate-500" : "text-slate-400")}>
                            {t('quotaChart.flatZero')}
                          </span>
                        )}
                      </div>
                      <div className={cn(
                        "text-base font-bold font-mono pl-3.5 mt-0.5",
                        isDark ? "text-white" : "text-slate-900"
                      )}>
                        {activePt.reads.toLocaleString()} <span className={cn("text-[11px] font-sans font-normal", isDark ? "text-slate-400" : "text-slate-500")}>{t('quotaChart.cumulative')}</span>
                      </div>
                    </div>
                  )}

                  {showWrites && (
                    <div>
                      <div className="flex items-center justify-between text-xs text-[#f59e0b] font-semibold gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-sm bg-[#f59e0b] inline-block" />
                          <span>{t('quotaDash.writes')}</span>
                        </div>
                        {activePt.intervalWrites > 0 ? (
                          <span className="text-[10px] font-mono font-medium text-amber-600 dark:text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                            {t('quotaChart.inPeriod', { count: activePt.intervalWrites.toLocaleString() })}
                          </span>
                        ) : (
                          <span className={cn("text-[10px] font-mono", isDark ? "text-slate-500" : "text-slate-400")}>
                            {t('quotaChart.flatZero')}
                          </span>
                        )}
                      </div>
                      <div className={cn(
                        "text-base font-bold font-mono pl-3.5 mt-0.5",
                        isDark ? "text-white" : "text-slate-900"
                      )}>
                        {activePt.writes.toLocaleString()} <span className={cn("text-[11px] font-sans font-normal", isDark ? "text-slate-400" : "text-slate-500")}>{t('quotaChart.cumulative')}</span>
                      </div>
                    </div>
                  )}

                  {showDeletes && (
                    <div>
                      <div className="flex items-center justify-between text-xs text-[#f43f5e] font-semibold gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rotate-45 bg-[#f43f5e] inline-block" />
                          <span>{t('quotaDash.deletes')}</span>
                        </div>
                        {activePt.intervalDeletes > 0 ? (
                          <span className="text-[10px] font-mono font-medium text-rose-600 dark:text-rose-400 bg-rose-500/10 px-1.5 py-0.5 rounded border border-rose-500/20">
                            {t('quotaChart.inPeriod', { count: activePt.intervalDeletes.toLocaleString() })}
                          </span>
                        ) : (
                          <span className={cn("text-[10px] font-mono", isDark ? "text-slate-500" : "text-slate-400")}>
                            {t('quotaChart.flatZero')}
                          </span>
                        )}
                      </div>
                      <div className={cn(
                        "text-base font-bold font-mono pl-3.5 mt-0.5",
                        isDark ? "text-white" : "text-slate-900"
                      )}>
                        {activePt.deletes.toLocaleString()} <span className={cn("text-[11px] font-sans font-normal", isDark ? "text-slate-400" : "text-slate-500")}>{t('quotaChart.cumulative')}</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
