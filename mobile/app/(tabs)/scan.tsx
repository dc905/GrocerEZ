import { CameraView, useCameraPermissions, type BarcodeType } from 'expo-camera';
import { router, useIsFocused } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Platform, View } from 'react-native';

import { Text } from '@/components/Text';

import { ProductRow } from '@/components/ProductRow';
import { WebBarcodeScanner } from '@/components/WebBarcodeScanner';
import { ReportPriceSheet } from '@/components/ReportPriceSheet';
import { Banner, Button, Card, Chip, Field, H1, H2, Icon, MascotSpot, Muted, Row, Screen } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { productName } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { useLang } from '@/lib/i18n';
import { colors, radius, space } from '@/lib/theme';
import type { BarcodeResult, ProductSummary } from '@/lib/types';

// Grocery products use EAN/UPC codes; ignoring QR codes etc. avoids false scans.
const PRODUCT_CODES: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e'];

/**
 * Scan a barcode → see the product's prices → add the price you see on the
 * shelf. Unknown products go to the "new product" screen (pre-filled from
 * Open Food Facts when it knows them). Every price becomes a price_report.
 */
export default function ScanScreen() {
  const { t, lang } = useLang();
  const focused = useIsFocused();
  const [mode, setMode] = useState<'barcode' | 'receipt'>('barcode');
  const [permission, requestPermission] = useCameraPermissions();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BarcodeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sheetFor, setSheetFor] = useState<ProductSummary | null>(null);
  const [thanks, setThanks] = useState(false);
  const lastCode = useRef<string | null>(null);
  // Web version: the browser camera is opened on a tap (browsers require it).
  const [webCam, setWebCam] = useState(false);
  const [webError, setWebError] = useState<'unsupported' | 'blocked' | null>(null);

  // Manual search (products without a barcode, like fruit and vegetables).
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ProductSummary[]>([]);

  const lookUp = useCallback(
    async (code: string) => {
      if (busy || code === lastCode.current) return;
      lastCode.current = code;
      setBusy(true);
      setError(null);
      setThanks(false);
      try {
        const res = await api.barcode(code);
        haptic.success();
        if (res.status === 'known') {
          setResult(res);
          setSheetFor(res.product); // straight to "what's the price?"
        } else {
          router.push({
            pathname: '/add-product',
            params: {
              barcode: res.barcode,
              suggestion: res.status === 'suggestion' ? JSON.stringify(res.suggestion) : '',
            },
          });
          lastCode.current = null;
        }
      } catch (e) {
        setError(e instanceof ApiError && e.status === 422 ? t('badBarcode') : (e as Error).message);
        lastCode.current = null;
      } finally {
        setBusy(false);
      }
    },
    [busy, t],
  );

  const reset = () => {
    setResult(null);
    setError(null);
    lastCode.current = null;
  };

  async function search(q: string) {
    setQuery(q);
    if (q.trim().length < 2) return setResults([]);
    try {
      setResults((await api.products(q)).slice(0, 6));
    } catch {
      setResults([]);
    }
  }

  const canUseCamera = Platform.OS !== 'web';
  const showCamera = canUseCamera && mode === 'barcode' && focused && !result && !sheetFor && permission?.granted;

  return (
    <Screen>
      <H1>{t('scanTitle')}</H1>
      <Row style={{ gap: space(2) }}>
        <Chip
          icon="barcode-outline"
          label={t('scanBarcode')}
          active={mode === 'barcode'}
          onPress={() => setMode('barcode')}
        />
        <Chip
          icon="receipt-outline"
          label={t('scanReceipt')}
          active={mode === 'receipt'}
          onPress={() => setMode('receipt')}
        />
      </Row>

      {mode === 'receipt' ? (
        <Card style={{ alignItems: 'center', paddingVertical: space(8), gap: space(3) }}>
          <Icon name="receipt-outline" size={56} color={colors.primary} />
          <Muted style={{ textAlign: 'center' }}>{t('scanReceiptText')}</Muted>
          <View
            style={{
              backgroundColor: colors.accentSoft,
              borderRadius: 999,
              paddingHorizontal: 10,
              paddingVertical: 3,
            }}>
            <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 12 }}>{t('comingNext')}</Text>
          </View>
          <Muted style={{ textAlign: 'center', fontSize: 12 }}>{t('receiptNote')}</Muted>
        </Card>
      ) : (
        <>
          {/* Camera */}
          {!canUseCamera ? (
            webError ? (
              <Banner tone="info" icon="information-circle">
                {webError === 'blocked' ? t('cameraBlocked') : t('webNoCamera')}
              </Banner>
            ) : webCam && focused && !result && !sheetFor ? (
              <View>
                <View>
                  <WebBarcodeScanner
                    active
                    onCode={(code) => lookUp(code)}
                    onError={(reason) => {
                      setWebError(reason);
                      setWebCam(false);
                    }}
                  />
                  <Text
                    style={{
                      position: 'absolute',
                      bottom: space(3),
                      alignSelf: 'center',
                      color: '#fff',
                      fontWeight: '700',
                    }}>
                    {busy ? t('loading') : t('scanAim')}
                  </Text>
                </View>
                <Button
                  title={t('closeCamera')}
                  variant="ghost"
                  icon="close"
                  onPress={() => setWebCam(false)}
                  style={{ marginTop: space(2) }}
                />
              </View>
            ) : (
              <Button title={t('openCamera')} icon="camera" onPress={() => setWebCam(true)} />
            )
          ) : !permission?.granted ? (
            <Card style={{ alignItems: 'center', gap: space(3), paddingVertical: space(6) }}>
              <Icon name="camera-outline" size={44} color={colors.primary} />
              <Muted style={{ textAlign: 'center' }}>{t('cameraPermission')}</Muted>
              <Button title={t('allowCamera')} icon="camera" onPress={requestPermission} />
            </Card>
          ) : showCamera ? (
            <View style={{ height: 260, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#000' }}>
              <CameraView
                style={{ flex: 1 }}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: PRODUCT_CODES }}
                onBarcodeScanned={busy ? undefined : ({ data }) => lookUp(data)}
              />
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: '12%',
                  right: '12%',
                  top: '35%',
                  height: '30%',
                  borderWidth: 3,
                  borderColor: '#fff',
                  borderRadius: radius.md,
                  opacity: 0.9,
                }}
              />
              <Text
                style={{
                  position: 'absolute',
                  bottom: space(3),
                  alignSelf: 'center',
                  color: '#fff',
                  fontWeight: '700',
                }}>
                {busy ? t('loading') : t('scanAim')}
              </Text>
            </View>
          ) : null}

          {/* Type the digits (web, damaged barcodes) */}
          {!result ? (
            <Row style={{ gap: space(2), alignItems: 'flex-end' }}>
              <View style={{ flex: 1 }}>
                <Field
                  label={t('typeBarcode')}
                  value={typed}
                  onChangeText={(v) => setTyped(v.replace(/[^\d]/g, ''))}
                  keyboardType="number-pad"
                  placeholder="0 55872 00100 6"
                  maxLength={14}
                  onSubmitEditing={() => lookUp(typed)}
                />
              </View>
              <Button title={t('lookUp')} onPress={() => lookUp(typed)} disabled={busy || typed.length < 8} />
            </Row>
          ) : null}

          {error ? <Text style={{ color: colors.bad }}>{error}</Text> : null}
          {thanks ? <MascotSpot message={t('thanks')} /> : null}

          {result?.status === 'known' ? (
            <View style={{ gap: space(2) }}>
              <ProductRow product={result.product} />
              <Row style={{ gap: space(2) }}>
                <Button
                  title={t('addPrice')}
                  icon="pricetag-outline"
                  onPress={() => setSheetFor(result.product)}
                  style={{ flex: 1 }}
                />
                <Button title={t('scanAgain')} variant="secondary" icon="scan" onPress={reset} style={{ flex: 1 }} />
              </Row>
            </View>
          ) : null}
        </>
      )}

      <H2>{t('orSearch')}</H2>
      <Field value={query} onChangeText={search} placeholder={t('searchPlaceholder')} />
      {results.map((p) => (
        <View key={p.id} style={{ gap: space(1) }}>
          <ProductRow product={p} />
          <Button
            title={`${t('addPrice')} · ${productName(p, lang)}`}
            variant="secondary"
            onPress={() => setSheetFor(p)}
          />
        </View>
      ))}

      {sheetFor ? (
        <ReportPriceSheet
          visible
          productId={sheetFor.id}
          productLabel={[sheetFor.brand, productName(sheetFor, lang)].filter(Boolean).join(' ')}
          source={result?.status === 'known' && result.product.id === sheetFor.id ? 'scan' : 'manual'}
          onClose={() => setSheetFor(null)}
          onSent={() => {
            setThanks(true);
            setTyped('');
            if (query) search(query);
            reset(); // ready for the next product
          }}
        />
      ) : null}
    </Screen>
  );
}
