export type GenerateRunOptions = {
  size: number;
  progress: (fraction: number) => void;
  cancelled: () => boolean;
};
