/** Picture dimensions and collar anchors are in the outfit's own pixels. */
export type Outfit = {
  id: string;
  label: string;
  /** Resolve relative to the deployed application, including its base path. */
  file: string;
  width: number;
  height: number;
  collarLeft: { x: number; y: number };
  collarRight: { x: number; y: number };
};

export const OUTFITS: readonly Outfit[] = [];
