import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import { createElement, useEffect, useRef } from 'react';
import { View } from 'react-native';

import { radius } from '@/lib/theme';

import type { WebBarcodeScannerProps } from './WebBarcodeScanner';

export type { WebBarcodeScannerProps };

// Grocery products: EAN/UPC only (fewer false reads than "every format").
const FORMATS = [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E];

/**
 * Barcode scanning in the browser (iPhone Safari included) with ZXing, which
 * reads the camera's video frames locally: no image leaves the phone.
 * Needs HTTPS (or localhost) and the person's permission.
 */
export function WebBarcodeScanner({ active, onCode, onError }: WebBarcodeScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // Always call the latest callbacks without restarting the camera.
  const onCodeRef = useRef(onCode);
  const onErrorRef = useRef(onError);
  onCodeRef.current = onCode;
  onErrorRef.current = onError;

  useEffect(() => {
    if (!active || !videoRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      onErrorRef.current('unsupported');
      return;
    }
    const hints = new Map();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, FORMATS);
    const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 150 });
    let controls: IScannerControls | null = null;
    let stopped = false;
    reader
      .decodeFromConstraints(
        { video: { facingMode: { ideal: 'environment' } }, audio: false },
        videoRef.current,
        (result) => {
          if (result) onCodeRef.current(result.getText());
        },
      )
      .then((c) => {
        controls = c;
        if (stopped) c.stop();
      })
      .catch(() => onErrorRef.current('blocked'));
    return () => {
      stopped = true;
      controls?.stop();
    };
  }, [active]);

  return (
    <View style={{ height: 260, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#000' }}>
      {createElement('video', {
        ref: videoRef,
        muted: true,
        playsInline: true,
        autoPlay: true,
        'aria-label': 'Camera',
        style: { width: '100%', height: '100%', objectFit: 'cover' },
      })}
    </View>
  );
}
