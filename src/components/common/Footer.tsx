import React from 'react';

export const Footer: React.FC = () => {
  return (
    <footer className="footer-root" role="contentinfo">
      <div className="app-container footer-container">
        <p className="footer-copy">
          PDF Toolkit runs in your browser. No account, no uploads, no tracking.
        </p>
      </div>

      <style>{`
        .footer-root {
          background: var(--bg-card);
          border-top: 1px solid var(--border-subtle);
          padding: 1.25rem 0;
          margin-top: auto;
        }
        .footer-container {
          text-align: center;
        }
        .footer-copy {
          font-size: 0.84rem;
          color: var(--text-muted);
        }
      `}</style>
    </footer>
  );
};
