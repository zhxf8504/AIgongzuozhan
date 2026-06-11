import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';

interface Props {
  children: ReactNode;
  componentName?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      error,
      errorInfo: null,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error(`[ErrorBoundary ${this.props.componentName || 'Unknown'}] 捕获到错误:`, error, errorInfo);
    this.setState({
      error,
      errorInfo,
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 bg-[#0a0a0a] flex items-center justify-center z-[10000]">
          <div className="max-w-2xl w-full mx-4 bg-[#1a1a1a] border border-red-900/50 rounded-lg p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 bg-red-900/30 rounded-full flex items-center justify-center">
                <AlertTriangle className="w-6 h-6 text-red-400" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-red-400">组件渲染错误</h2>
                <p className="text-sm text-gray-400">
                  {this.props.componentName ? `${this.props.componentName} 组件` : '应用'}出现了错误
                </p>
              </div>
            </div>

            <div className="bg-gray-900/50 rounded-lg p-4 mb-4">
              <div className="text-sm font-mono">
                <div className="text-red-300 mb-2">
                  <strong>错误信息:</strong>
                </div>
                <div className="text-gray-300 whitespace-pre-wrap">
                  {this.state.error?.toString()}
                </div>
              </div>
            </div>

            {this.state.errorInfo && (
              <details className="bg-gray-900/50 rounded-lg p-4 mb-4">
                <summary className="text-sm text-gray-400 cursor-pointer hover:text-gray-300">
                  查看详细堆栈信息
                </summary>
                <pre className="mt-2 text-xs text-gray-400 overflow-auto max-h-64">
                  {this.state.errorInfo.componentStack}
                </pre>
              </details>
            )}

            <div className="flex gap-3">
              <button
                onClick={() => {
                  this.setState({ hasError: false, error: null, errorInfo: null });
                }}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors"
              >
                尝试恢复
              </button>
              <button
                onClick={() => window.location.reload()}
                className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors"
              >
                刷新页面
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
