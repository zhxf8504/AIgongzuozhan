/**
 * 告警面板组件
 * 显示系统告警和规则配置
 */

import React, { useState, useEffect } from 'react';
import { performanceMonitor } from '../services/monitoring';
import { Alert, AlertRule } from '../services/monitoring/types';
import { AlertTriangle, AlertCircle, CheckCircle, Bell, BellOff, Settings } from 'lucide-react';

export const AlertPanel: React.FC = () => {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [rules, setRules] = useState<AlertRule[]>([]);
  const [stats, setStats] = useState<any>(null);

  // 刷新告警数据
  const refreshAlerts = () => {
    const newAlerts = performanceMonitor.getAlerts();
    const newRules = performanceMonitor.getAlertRules();
    const newStats = performanceMonitor.getStats(60); // 最近60分钟

    setAlerts(newAlerts);
    setRules(newRules);
    setStats(newStats);
  };

  useEffect(() => {
    refreshAlerts();

    // ❌ 已禁用自动轮询（原：每10秒自动刷新）
    // 降低API请求频率，避免429错误
    // const interval = setInterval(refreshAlerts, 10000);
    // return () => clearInterval(interval);
  }, []);

  // 计算告警级别
  const getAlertSeverity = (): 'none' | 'warning' | 'critical' => {
    if (alerts.length === 0) return 'none';

    const hasCritical = alerts.some(a => a.severity === 'critical' || a.severity === 'error');
    if (hasCritical) return 'critical';

    return 'warning';
  };

  // 切换规则启用状态
  const toggleRule = (ruleId: string) => {
    const rule = rules.find(r => r.id === ruleId);
    if (rule) {
      rule.enabled = !rule.enabled;
      performanceMonitor.getAlertRules(); // 触发保存
      refreshAlerts();
    }
  };

  // 清除所有告警
  const clearAllAlerts = () => {
    performanceMonitor.clearAlerts();
    refreshAlerts();
  };

  const severity = getAlertSeverity();

  // 获取规则当前值
  const getRuleCurrentValue = (rule: AlertRule): number => {
    if (!stats) return 0;

    switch (rule.type) {
      case 'success_rate':
        return stats.successRate;
      case 'wait_time':
        return stats.avgWaitTime;
      case 'error_rate':
        const errorRate = stats.totalTasks > 0
          ? ((stats.failedCount + stats.timeoutCount) / stats.totalTasks) * 100
          : 0;
        return errorRate;
      default:
        return 0;
    }
  };

  // 检查规则是否触发
  const isRuleTriggered = (rule: AlertRule): boolean => {
    const currentValue = getRuleCurrentValue(rule);

    switch (rule.type) {
      case 'success_rate':
        return currentValue < rule.threshold;
      case 'wait_time':
      case 'error_rate':
        return currentValue > rule.threshold;
      default:
        return false;
    }
  };

  return (
    <div className="space-y-4">
      {/* 标题栏 */}
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <Bell className={`w-6 h-6 ${
            severity === 'critical' ? 'text-red-500' :
            severity === 'warning' ? 'text-yellow-500' :
            'text-gray-400'
          }`} />
          系统告警
        </h2>

        {/* 告警状态徽章 */}
        <div className="flex items-center gap-2">
          {severity === 'none' && (
            <span className="px-3 py-1 bg-green-100 text-green-700 rounded-full text-sm font-medium flex items-center gap-1">
              <CheckCircle className="w-4 h-4" />
              无告警
            </span>
          )}
          {severity === 'warning' && (
            <span className="px-3 py-1 bg-yellow-100 text-yellow-700 rounded-full text-sm font-medium flex items-center gap-1">
              <AlertCircle className="w-4 h-4" />
              {alerts.length} 个警告
            </span>
          )}
          {severity === 'critical' && (
            <span className="px-3 py-1 bg-red-100 text-red-700 rounded-full text-sm font-medium flex items-center gap-1 animate-pulse">
              <AlertTriangle className="w-4 h-4" />
              严重告警
            </span>
          )}
        </div>
      </div>

      {/* 活跃告警列表 */}
      {alerts.length > 0 && (
        <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
          <div className="flex justify-between items-center mb-3">
            <h3 className="font-semibold text-gray-900">活跃告警</h3>
            <button
              onClick={clearAllAlerts}
              className="text-xs text-gray-500 hover:text-red-600"
            >
              清除全部
            </button>
          </div>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {alerts.slice().reverse().map((alert) => (
              <div
                key={alert.id}
                className={`p-3 rounded border ${
                  alert.severity === 'critical' || alert.severity === 'error'
                    ? 'bg-red-50 border-red-200'
                    : alert.severity === 'warning'
                    ? 'bg-yellow-50 border-yellow-200'
                    : 'bg-blue-50 border-blue-200'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      {(alert.severity === 'critical' || alert.severity === 'error') && (
                        <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0" />
                      )}
                      {alert.severity === 'warning' && (
                        <AlertCircle className="w-4 h-4 text-yellow-500 flex-shrink-0" />
                      )}
                      <span className="font-medium text-sm text-gray-900">{alert.message}</span>
                    </div>
                    <p className="text-xs text-gray-500 mt-1">
                      {new Date(alert.timestamp).toLocaleString('zh-CN')}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 告警规则配置 */}
      <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
        <h3 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
          <Settings className="w-5 h-5 text-gray-500" />
          告警规则
        </h3>
        <div className="space-y-3">
          {rules.map((rule) => {
            const currentValue = getRuleCurrentValue(rule);
            const triggered = isRuleTriggered(rule);

            return (
              <div
                key={rule.id}
                className={`p-3 rounded border ${
                  triggered && rule.enabled
                    ? 'bg-red-50 border-red-200'
                    : 'bg-gray-50 border-gray-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => toggleRule(rule.id)}
                        className={`w-10 h-5 rounded-full transition-colors relative ${
                          rule.enabled ? 'bg-blue-500' : 'bg-gray-300'
                        }`}
                      >
                        <div
                          className={`w-4 h-4 bg-white rounded-full absolute top-0.5 transition-transform ${
                            rule.enabled ? 'translate-x-5' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                      <span className="font-medium text-sm text-gray-900">{rule.name}</span>
                    </div>
                    <div className="mt-2 text-xs text-gray-600 ml-12">
                      <div className="flex items-center gap-2">
                        <span>当前值:</span>
                        <span className={`font-medium ${
                          triggered ? 'text-red-600' : 'text-green-600'
                        }`}>
                          {currentValue.toFixed(1)}{rule.type === 'success_rate' || rule.type === 'error_rate' ? '%' : '秒'}
                        </span>
                        <span className="text-gray-400">|</span>
                        <span>阈值:</span>
                        <span className="font-medium text-gray-700">
                          {rule.type === 'success_rate' ? '≥' : '≤'} {rule.threshold}{rule.type === 'success_rate' || rule.type === 'error_rate' ? '%' : '秒'}
                        </span>
                      </div>
                    </div>
                  </div>
                  {triggered && rule.enabled && (
                    <AlertTriangle className="w-5 h-5 text-red-500 flex-shrink-0 animate-pulse" />
                  )}
                  {!triggered && rule.enabled && (
                    <CheckCircle className="w-5 h-5 text-green-500 flex-shrink-0" />
                  )}
                  {!rule.enabled && (
                    <BellOff className="w-5 h-5 text-gray-400 flex-shrink-0" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 操作按钮 */}
      <div className="flex gap-3">
        <button
          onClick={refreshAlerts}
          className="px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 transition-colors"
        >
          刷新状态
        </button>
        <button
          onClick={() => performanceMonitor.printStats(60)}
          className="px-4 py-2 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 transition-colors"
        >
          查看详细报告
        </button>
      </div>
    </div>
  );
};
