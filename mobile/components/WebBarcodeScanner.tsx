/**
 * Native placeholder: on phones the Scan tab uses expo-camera directly.
 * The web version lives in WebBarcodeScanner.web.tsx (Metro picks it on web).
 */
export interface WebBarcodeScannerProps {
  active: boolean;
  onCode: (code: string) => void;
  onError: (reason: 'unsupported' | 'blocked') => void;
}

export function WebBarcodeScanner(_: WebBarcodeScannerProps) {
  return null;
}
