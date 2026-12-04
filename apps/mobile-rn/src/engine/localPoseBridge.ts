import { NativeModules } from 'react-native';

export interface LocalModelCacheInfo {
  ready: boolean;
  exists: boolean;
  modelName: string;
  source: 'bundled' | 'server' | string;
  sha256: string;
  sizeBytes: number;
  updatedAtMs: number;
  imgsz: number;
  numKpts: number;
  threads: number;
  provider: string;
  framePath0: string;
  framePath1: string;
  updated?: boolean;
  upToDate?: boolean;
}

export interface LocalRawDetection {
  bbox: [number, number, number, number];
  score: number;
  cls: number;
  /** [xPx, yPx, conf] dalam koordinat gambar sumber */
  keypoints: [number, number, number][];
}

export interface LocalInferResult {
  inferMs: number;
  frameW: number;
  frameH: number;
  numKpts: number;
  detections: LocalRawDetection[];
}

interface SkelioPoseNative {
  initModel(): Promise<LocalModelCacheInfo>;
  getCacheInfo(): Promise<LocalModelCacheInfo>;
  resetModelCache(): Promise<LocalModelCacheInfo>;
  syncModelFromServer(baseUrl: string, token: string): Promise<LocalModelCacheInfo>;
  inferFile(
    filePath: string,
    confThresh: number,
    iouThresh: number,
    maxPersons: number,
  ): Promise<LocalInferResult>;
}

const nativePose: SkelioPoseNative | undefined = NativeModules.SkelioPose;

export const localPoseBridge = {
  isAvailable(): boolean {
    return Boolean(nativePose?.initModel && nativePose?.inferFile);
  },

  async initModel(): Promise<LocalModelCacheInfo> {
    if (!nativePose?.initModel) {
      throw new Error('Modul ONNX Runtime lokal tidak tersedia di platform ini.');
    }
    return nativePose.initModel();
  },

  async getCacheInfo(): Promise<LocalModelCacheInfo | null> {
    if (!nativePose?.getCacheInfo) {
      return null;
    }
    try {
      return await nativePose.getCacheInfo();
    } catch {
      return null;
    }
  },

  async resetModelCache(): Promise<LocalModelCacheInfo> {
    if (!nativePose?.resetModelCache) {
      throw new Error('Modul ONNX Runtime lokal tidak tersedia.');
    }
    return nativePose.resetModelCache();
  },

  async syncModelFromServer(baseUrl: string, token = ''): Promise<LocalModelCacheInfo> {
    if (!nativePose?.syncModelFromServer) {
      throw new Error('Modul ONNX Runtime lokal tidak tersedia.');
    }
    return nativePose.syncModelFromServer(baseUrl, token);
  },

  async inferFile(
    filePath: string,
    confThresh = 0.35,
    iouThresh = 0.55,
    maxPersons = 3,
  ): Promise<LocalInferResult> {
    if (!nativePose?.inferFile) {
      throw new Error('Modul ONNX Runtime lokal tidak tersedia.');
    }
    return nativePose.inferFile(filePath, confThresh, iouThresh, maxPersons);
  },
};
