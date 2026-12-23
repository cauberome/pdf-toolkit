import React, { useEffect, useRef } from 'react';
import {
  Layers,
  FileEdit,
  Scissors,
  Image as ImageIcon,
  Sparkles,
  Minimize2,
  Crop,
  FilePlus2,
  Camera,
} from 'lucide-react';

interface HeaderProps {
  currentRoute: string;
  onNavigate: (route: string) => void;
}

export const Header: React.FC<HeaderProps> = ({ currentRoute, onNavigate }) => {
  const activeTabRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeTabRef.current?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
  }, [currentRoute]);

  const navItems = [
    { id: '', label: 'Overview', icon: Sparkles },
    { id: 'merge', label: 'Merge', icon: Layers },
    { id: 'edit', label: 'Delete / Reorder', icon: FileEdit },
    { id: 'split', label: 'Split', icon: Scissors },
    { id: 'convert', label: 'Convert', icon: ImageIcon },
    { id: 'compress', label: 'Compress', icon: Minimize2 },
    { id: 'crop', label: 'Crop', icon: Crop },
    { id: 'add-pages', label: 'Add Pages', icon: FilePlus2 },
    { id: 'id-photo', label: 'ID Photo', icon: Camera },
  ];

  return (
    <header className="header-root" role="banner">
      <div className="app-container header-container">
        {/* Brand: white sheet with folded corner and PDF in --desk-red */}
        <button
          type="button"
          className="brand-logo"
          onClick={() => onNavigate('')}
          aria-label="PDF Toolkit Home"
        >
          <svg
            className="brand-sheet"
            viewBox="0 0 36 42"
            width="32"
            height="37"
            aria-hidden="true"
          >
            <path
              d="M3 2 H24 L33 11 V39 Q33 40 32 40 H4 Q3 40 3 39 V3 Q3 2 4 2 Z"
              fill="var(--desk-paper)"
              stroke="var(--border-medium)"
              strokeWidth="1.5"
            />
            <polygon points="24,2 33,11 24,11" fill="var(--desk-rule)" />
            <text
              x="18"
              y="30"
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="800"
              fill="var(--desk-red)"
            >
              PDF
            </text>
          </svg>
          <span className="brand-text-block">
            <span className="brand-title">PDF Toolkit</span>
          </span>
        </button>

        {/* Navigation */}
        <nav className="header-nav" aria-label="Main Navigation">
          <ul className="nav-list">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = currentRoute === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    ref={isActive ? activeTabRef : undefined}
                    className={`nav-link ${isActive ? 'active' : ''}`}
                    onClick={() => onNavigate(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    aria-label={item.label}
                    title={item.label}
                  >
                    <Icon size={16} className="nav-icon" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      <style>{`
        .header-root {
          background: var(--bg-card);
          border-bottom: 1px solid var(--border-subtle);
          position: sticky;
          top: 0;
          z-index: 100;
          box-shadow: var(--shadow-sm);
        }
        .header-container {
          display: flex;
          align-items: center;
          justify-content: space-between;
          height: 66px;
          gap: 1rem;
        }
        .brand-logo {
          display: flex;
          align-items: center;
          gap: 0.65rem;
          text-align: left;
          background: none;
          border: none;
          cursor: pointer;
          flex-shrink: 0;
        }
        .brand-sheet {
          display: block;
          flex-shrink: 0;
        }
        .brand-text-block {
          display: flex;
          flex-direction: column;
        }
        .brand-title {
          font-family: var(--font-heading);
          font-weight: 700;
          font-size: 1.1rem;
          color: var(--text-primary);
          line-height: 1.1;
          white-space: nowrap;
        }
        .header-nav {
          display: flex;
          align-items: center;
          min-width: 0;
          flex: 1 1 auto;
          justify-content: flex-end;
        }
        .nav-list {
          display: flex;
          align-items: center;
          gap: 0.15rem;
          list-style: none;
          overflow-x: auto;
          scrollbar-width: thin;
          min-width: 0;
        }
        .nav-list > li {
          flex: 0 0 auto;
        }
        .nav-link {
          display: inline-flex;
          align-items: center;
          gap: 0.35rem;
          padding: 0.45rem 0.55rem;
          border-radius: var(--radius-md);
          font-size: 0.875rem;
          font-weight: 500;
          color: var(--text-secondary);
          transition: background-color var(--transition-fast), color var(--transition-fast),
            border-color var(--transition-fast);
          border: 1px solid transparent;
          white-space: nowrap;
        }
        .nav-link:hover {
          color: var(--text-primary);
          background: var(--surface-sunken);
        }
        .nav-link.active {
          color: var(--accent-primary);
          background: var(--accent-primary-light);
          border-color: var(--accent-primary-border);
        }
        .nav-icon {
          color: currentColor;
        }
        @media (max-width: 1160px) {
          .nav-link span {
            display: none;
          }
          .nav-link {
            padding: 0.5rem;
          }
        }
        @media (max-width: 480px) {
          .brand-text-block {
            display: none;
          }
        }
      `}</style>
    </header>
  );
};
