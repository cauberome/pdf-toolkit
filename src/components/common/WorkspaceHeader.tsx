import React, { useRef } from 'react';
import { DeskArt } from '../desk/DeskArt';
import { ToolId } from '../desk/tools';
import { usePlayOnce } from '../desk/usePlayOnce';

interface WorkspaceHeaderProps {
  tool: ToolId;
  title: string;
  subtitle: string;
  children?: React.ReactNode;
}

export const WorkspaceHeader: React.FC<WorkspaceHeaderProps> = ({
  tool,
  title,
  subtitle,
  children,
}) => {
  const artRef = useRef<HTMLDivElement | null>(null);
  const { playing, play, done } = usePlayOnce(artRef);

  return (
    <div className="workspace-header">
      <div className="workspace-title-box">
        <div
          ref={artRef}
          className="workspace-art"
          onPointerEnter={(event) => {
            if (event.pointerType === 'mouse') play();
          }}
        >
          <DeskArt tool={tool} playing={playing} onDone={done} />
        </div>
        <div>
          <h1 className="workspace-title">{title}</h1>
          <p className="workspace-subtitle">{subtitle}</p>
        </div>
      </div>

      {children}

      <style>{`
        .workspace-art {
          width: 96px;
          flex-shrink: 0;
        }
        @media (max-width: 599px) {
          .workspace-art {
            width: 72px;
          }
        }
      `}</style>
    </div>
  );
};
