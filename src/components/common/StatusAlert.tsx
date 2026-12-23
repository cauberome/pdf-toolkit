import React from 'react';
import { AlertCircle, CheckCircle, Info, AlertTriangle, X } from 'lucide-react';

export type AlertType = 'error' | 'success' | 'warning' | 'info';

interface StatusAlertProps {
  type: AlertType;
  message: string;
  title?: string;
  onDismiss?: () => void;
}

export const StatusAlert: React.FC<StatusAlertProps> = ({
  type,
  message,
  title,
  onDismiss,
}) => {
  const getIcon = () => {
    switch (type) {
      case 'error':
        return <AlertCircle size={20} className="alert-icon text-rose" />;
      case 'success':
        return <CheckCircle size={20} className="alert-icon text-emerald" />;
      case 'warning':
        return <AlertTriangle size={20} className="alert-icon text-amber" />;
      case 'info':
      default:
        return <Info size={20} className="alert-icon text-cyan" />;
    }
  };

  return (
    <div
      className={`alert-root alert-${type}`}
      role={type === 'error' ? 'alert' : 'status'}
      aria-live={type === 'error' ? 'assertive' : 'polite'}
    >
      <div className="alert-icon-container">
        {getIcon()}
      </div>

      <div className="alert-body">
        {title && <p className="alert-title">{title}</p>}
        <p className="alert-message">{message}</p>
      </div>

      {onDismiss && (
        <button
          className="alert-dismiss-btn"
          onClick={onDismiss}
          aria-label="Dismiss message"
        >
          <X size={16} />
        </button>
      )}

      <style>{`
        .alert-root {
          display: flex;
          align-items: flex-start;
          gap: 0.85rem;
          padding: 1rem 1.25rem;
          border-radius: var(--radius-md);
          margin: 1rem 0;
          animation: fadeIn 0.25s ease-out;
        }
        .alert-error {
          background: var(--accent-rose-light);
          border: 1px solid var(--accent-rose-border);
          color: var(--accent-rose);
        }
        .alert-success {
          background: var(--accent-emerald-light);
          border: 1px solid var(--accent-emerald-border);
          color: var(--accent-emerald);
        }
        .alert-warning {
          background: var(--accent-amber-light);
          border: 1px solid var(--accent-amber-border);
          color: var(--accent-amber);
        }
        .alert-info {
          background: var(--accent-cyan-light);
          border: 1px solid var(--accent-cyan-border);
          color: var(--accent-cyan);
        }
        .alert-icon-container {
          flex-shrink: 0;
          margin-top: 0.1rem;
        }
        .text-rose { color: var(--accent-rose); }
        .text-emerald { color: var(--accent-emerald); }
        .text-amber { color: var(--accent-amber); }
        .text-cyan { color: var(--accent-cyan); }
        .alert-body {
          flex: 1;
        }
        .alert-title {
          font-weight: 700;
          font-size: 0.92rem;
          margin-bottom: 0.2rem;
          color: var(--text-primary);
        }
        .alert-message {
          font-size: 0.85rem;
          line-height: 1.4;
          color: inherit;
        }
        .alert-dismiss-btn {
          background: none;
          border: none;
          color: inherit;
          opacity: 0.75;
          cursor: pointer;
          padding: 0.2rem;
          border-radius: var(--radius-sm);
        }
        .alert-dismiss-btn:hover {
          opacity: 1;
          background: var(--surface-sunken);
        }
      `}</style>
    </div>
  );
};
