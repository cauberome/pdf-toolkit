import React, { useRef } from 'react';
import { DeskArt } from '../desk/DeskArt';
import { TOOLS } from '../desk/tools';
import { usePlayOnce } from '../desk/usePlayOnce';

interface DashboardProps {
  onNavigate: (route: string) => void;
}

interface DeskItemProps {
  tool: (typeof TOOLS)[number];
  onNavigate: (route: string) => void;
}

const DeskItem: React.FC<DeskItemProps> = ({ tool, onNavigate }) => {
  const itemRef = useRef<HTMLLIElement | null>(null);
  const { playing, play, done } = usePlayOnce(itemRef);
  const descId = `desk-desc-${tool.id}`;

  return (
    <li
      ref={itemRef}
      className={`desk-item desk-item-${tool.id}`}
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') play();
      }}
    >
      <div className="desk-art-wrap">
        <DeskArt tool={tool.id} playing={playing} onDone={done} />
      </div>
      <h3 className="desk-title">
        <button
          type="button"
          className="desk-trigger"
          aria-describedby={descId}
          onClick={() => onNavigate(tool.id)}
          onFocus={play}
        >
          {tool.title}
        </button>
      </h3>
      <p id={descId} className="desk-line">
        {tool.line}
      </p>
    </li>
  );
};

export const Dashboard: React.FC<DashboardProps> = ({ onNavigate }) => {
  return (
    <div className="desk-root">
      <header className="desk-intro">
        <h1 className="desk-heading">What does your file need?</h1>
        <p className="desk-subline">
          Everything runs in this browser. Your files are never uploaded.
        </p>
      </header>

      <section aria-label="PDF tools on the desk">
        <ul className="desk-grid">
          {TOOLS.map((tool) => (
            <DeskItem
              key={tool.id}
              tool={tool}
              onNavigate={onNavigate}
            />
          ))}
        </ul>
      </section>

      <style>{`
        .desk-root {
          display: flex;
          flex-direction: column;
          gap: 2rem;
        }
        .desk-intro {
          display: flex;
          flex-direction: column;
          gap: 0.4rem;
          padding-top: 0.5rem;
        }
        .desk-heading {
          font-size: 2rem;
          font-weight: 800;
          letter-spacing: -0.025em;
          color: var(--text-primary);
        }
        @media (min-width: 768px) {
          .desk-heading {
            font-size: 2.65rem;
          }
        }
        .desk-subline {
          font-size: 1rem;
          color: var(--text-secondary);
        }
        .desk-grid {
          list-style: none;
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 1.5rem 1.25rem;
          align-items: end;
        }
        .desk-item {
          position: relative;
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          gap: 0.45rem;
          padding: 0.5rem 0.25rem;
        }
        .desk-item-merge,
        .desk-item-add-pages {
          grid-column: 1 / -1;
        }
        .desk-art-wrap {
          width: 100%;
          max-width: 210px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .desk-title {
          font-size: 1.1rem;
          font-weight: 700;
          color: var(--text-primary);
          line-height: 1.25;
        }
        .desk-trigger {
          color: inherit;
          font: inherit;
          text-align: center;
        }
        .desk-trigger::after {
          content: '';
          position: absolute;
          inset: 0;
        }
        .desk-item:hover .desk-trigger,
        .desk-trigger:focus-visible {
          text-decoration: underline;
          text-underline-offset: 4px;
          color: var(--accent-primary);
        }
        .desk-line {
          font-size: 0.86rem;
          color: var(--text-muted);
          max-width: 28ch;
          line-height: 1.4;
        }
        @media (max-width: 599px) {
          .desk-root {
            gap: 1.25rem;
          }
          .desk-heading {
            font-size: 1.65rem;
          }
          .desk-subline {
            font-size: 0.9rem;
          }
          .desk-grid {
            gap: 1rem 0.75rem;
          }
          .desk-art-wrap {
            max-width: 128px;
          }
          .desk-item-merge .desk-art-wrap,
          .desk-item-add-pages .desk-art-wrap {
            max-width: 156px;
          }
          .desk-title {
            font-size: 0.98rem;
          }
          .desk-line {
            font-size: 0.78rem;
          }
        }
        @media (min-width: 600px) and (max-width: 999px) {
          .desk-item-merge .desk-art-wrap,
          .desk-item-add-pages .desk-art-wrap {
            max-width: 320px;
          }
        }
        @media (min-width: 1000px) {
          .desk-grid {
            grid-template-columns: repeat(12, minmax(0, 1fr));
            grid-template-areas:
              'merge merge merge merge merge split split split split photo photo photo'
              'merge merge merge merge merge edit  edit  edit  conv  conv  conv  conv'
              'comp  comp  comp  crop  crop  crop  crop  crop  add   add   add   add';
            gap: 2rem 1.5rem;
            align-items: center;
          }
          .desk-item {
            grid-column: auto;
            padding: 0.75rem 0.5rem;
          }
          .desk-item-merge { grid-area: merge; }
          .desk-item-split { grid-area: split; }
          .desk-item-id-photo { grid-area: photo; }
          .desk-item-edit { grid-area: edit; }
          .desk-item-convert { grid-area: conv; }
          .desk-item-compress { grid-area: comp; }
          .desk-item-crop { grid-area: crop; }
          .desk-item-add-pages { grid-area: add; }
          .desk-item-merge .desk-art-wrap {
            max-width: 460px;
          }
          .desk-item-crop .desk-art-wrap,
          .desk-item-split .desk-art-wrap,
          .desk-item-convert .desk-art-wrap,
          .desk-item-add-pages .desk-art-wrap {
            max-width: 270px;
          }
          .desk-item-id-photo .desk-art-wrap,
          .desk-item-edit .desk-art-wrap,
          .desk-item-compress .desk-art-wrap {
            max-width: 220px;
          }
        }
      `}</style>
    </div>
  );
};
