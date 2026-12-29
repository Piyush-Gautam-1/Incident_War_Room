import React from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MetricSnapshot } from '@war-room/shared';

interface HealthChartsProps {
  metrics: MetricSnapshot[];
  status: string;
}

export const HealthCharts: React.FC<HealthChartsProps> = ({ metrics, status }) => {
  const isCritical = status === 'critical';
  const isDegraded = status === 'degraded';

  const strokeColor = isCritical ? '#ef4444' : isDegraded ? '#f59e0b' : '#10b981';
  const fillColor = isCritical ? '#ef4444' : isDegraded ? '#f59e0b' : '#10b981';
  const borderClass = isCritical
    ? 'border-red-500/60 shadow-red-500/10'
    : isDegraded
      ? 'border-amber-500/50 shadow-amber-500/10'
      : 'border-emerald-500/40 shadow-emerald-500/10';

  const chartData = metrics.map((m) => ({
    time: new Date(m.timestamp).toLocaleTimeString([], { minute: '2-digit', second: '2-digit' }),
    errorPct: Math.round(m.errorRate * 1000) / 10,
    p95Ms: Math.round(m.p95LatencyMs),
    rssMb: Math.round(m.memoryRssMb),
  }));

  return (
    <div className={`grid grid-cols-1 md:grid-cols-3 gap-3 p-3 rounded-xl border bg-slate-900/70 shadow-lg ${borderClass}`}>
      <div className="h-44">
        <div className="flex items-center justify-between mb-1 px-1">
          <span className="text-xs font-medium text-slate-300">Error Rate (%)</span>
          <span className="text-xs font-mono" style={{ color: strokeColor }}>
            {chartData.length ? `${chartData[chartData.length - 1].errorPct}%` : '0%'}
          </span>
        </div>
        <ResponsiveContainer width="100%" height="88%">
          <AreaChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#64748b' }} hide />
            <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#64748b' }} width={32} />
            <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
            <Area type="monotone" dataKey="errorPct" stroke={strokeColor} fill={fillColor} fillOpacity={0.2} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="h-44">
        <div className="flex items-center justify-between mb-1 px-1">
          <span className="text-xs font-medium text-slate-300">p95 Latency (ms)</span>
          <span className="text-xs font-mono" style={{ color: strokeColor }}>
            {chartData.length ? `${chartData[chartData.length - 1].p95Ms}ms` : '0ms'}
          </span>
        </div>
        <ResponsiveContainer width="100%" height="88%">
          <AreaChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#64748b' }} hide />
            <YAxis tick={{ fontSize: 10, fill: '#64748b' }} width={40} />
            <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
            <Area type="monotone" dataKey="p95Ms" stroke={strokeColor} fill={fillColor} fillOpacity={0.2} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="h-44">
        <div className="flex items-center justify-between mb-1 px-1">
          <span className="text-xs font-medium text-slate-300">Memory RSS (MB)</span>
          <span className="text-xs font-mono text-cyan-400">
            {chartData.length ? `${chartData[chartData.length - 1].rssMb}MB` : '0MB'}
          </span>
        </div>
        <ResponsiveContainer width="100%" height="88%">
          <AreaChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#64748b' }} hide />
            <YAxis tick={{ fontSize: 10, fill: '#64748b' }} width={40} />
            <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
            <Area type="monotone" dataKey="rssMb" stroke="#22d3ee" fill="#22d3ee" fillOpacity={0.15} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
