/* Shared native UI kit for ReConnect AI.
   Ports frontend/src/styles/{tokens,components}.css: pill buttons, soft
   pills, cards, fields, switch rows, search + filter pills, notices. */

import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';
import { Info, Search, TriangleAlert } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';

/* ---------- helpers ---------- */

const AVATAR_COLORS = ['#6255e8', '#e85a4f', '#16a34a', '#0ea5e9', '#d946ef'];

export function colorFor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diff) || diff < 0) return 'just now';
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(iso);
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function errMessage(err: unknown, fallback = 'Something went wrong.'): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/* ---------- layout ---------- */

export function Screen({
  children,
  scroll = true,
  padded = true,
  style,
}: {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const body = (
    <View style={[styles.screenInner, padded && styles.padded, style]}>{children}</View>
  );
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]}>
      {/* Lifts content above the keyboard so the focused field stays visible. */}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {scroll ? (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {body}
          </ScrollView>
        ) : (
          body
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors, theme } = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.lineSoft,
          shadowColor: theme === 'dark' ? '#000' : '#171717',
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function Divider() {
  const { colors } = useTheme();
  return <View style={[styles.divider, { backgroundColor: colors.lineSoft }]} />;
}

/** Web `.page-head`: display title + soft subtitle. */
export function PageHead({ title, sub }: { title: string; sub?: string }) {
  const { colors, fonts } = useTheme();
  return (
    <View style={styles.pageHead}>
      <Text style={[styles.pageTitle, { color: colors.text, fontFamily: fonts.displayHeavy }]}>
        {title}
      </Text>
      {sub ? (
        <Text style={[styles.pageSub, { color: colors.textSoft, fontFamily: fonts.body }]}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

/** Web `.notice`: tinted callout with an icon. */
export function Notice({
  tone = 'indigo',
  children,
}: {
  tone?: 'indigo' | 'coral';
  children: ReactNode;
}) {
  const { colors, fonts } = useTheme();
  const Icon = tone === 'indigo' ? Info : TriangleAlert;
  const bg = tone === 'indigo' ? colors.accentSoft : colors.coralSoft;
  const fg = tone === 'indigo' ? colors.accentInk : colors.coralText;
  const border = tone === 'indigo' ? colors.accentLine : colors.coralLine;
  return (
    <View style={[styles.notice, { backgroundColor: bg, borderColor: border }]}>
      <Icon size={18} color={fg} />
      <Text style={[styles.noticeText, { color: fg, fontFamily: fonts.bodyMedium }]}>
        {children}
      </Text>
    </View>
  );
}

/* ---------- text ---------- */

/* Custom font families + fontWeight don't mix on native (the OS looks for a
   missing bold variant file), so text components translate a style weight
   into the matching loaded family. An explicit fontFamily in style wins. */
function resolveTextStyle(
  base: { fontFamily: string; bold: string; semibold: string },
  style: StyleProp<TextStyle> | undefined,
): { fontFamily: string; rest: TextStyle } {
  const flat = StyleSheet.flatten(style) ?? {};
  const { fontFamily, fontWeight, ...rest } = flat;
  if (fontFamily) return { fontFamily, rest: rest as TextStyle };
  const w = String(fontWeight ?? '');
  if (w === '700' || w === 'bold' || w === '800' || w === '900') {
    return { fontFamily: base.bold, rest: rest as TextStyle };
  }
  if (w === '600' || w === 'semibold' || w === '500' || w === 'medium') {
    return { fontFamily: base.semibold, rest: rest as TextStyle };
  }
  return { fontFamily: base.fontFamily, rest: rest as TextStyle };
}

export function H1({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  const { colors, fonts } = useTheme();
  const r = resolveTextStyle(
    { fontFamily: fonts.displayHeavy, bold: fonts.displayHeavy, semibold: fonts.displayBold },
    style,
  );
  return (
    <Text style={[styles.h1, { color: colors.text, fontFamily: r.fontFamily }, r.rest]}>
      {children}
    </Text>
  );
}

export function H2({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  const { colors, fonts } = useTheme();
  const r = resolveTextStyle(
    { fontFamily: fonts.displayBold, bold: fonts.displayHeavy, semibold: fonts.display },
    style,
  );
  return (
    <Text style={[styles.h2, { color: colors.text, fontFamily: r.fontFamily }, r.rest]}>
      {children}
    </Text>
  );
}

export function P({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  const { colors, fonts } = useTheme();
  const r = resolveTextStyle(
    { fontFamily: fonts.body, bold: fonts.bodyBold, semibold: fonts.bodySemibold },
    style,
  );
  return (
    <Text style={[styles.p, { color: colors.text, fontFamily: r.fontFamily }, r.rest]}>
      {children}
    </Text>
  );
}

export function Muted({
  children,
  style,
  numberOfLines,
}: {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  const { colors, fonts } = useTheme();
  const r = resolveTextStyle(
    { fontFamily: fonts.body, bold: fonts.bodyBold, semibold: fonts.bodySemibold },
    style,
  );
  return (
    <Text
      style={[styles.muted, { color: colors.textSoft, fontFamily: r.fontFamily }, r.rest]}
      numberOfLines={numberOfLines}
    >
      {children}
    </Text>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  const { colors, fonts } = useTheme();
  return (
    <Text style={[styles.sectionLabel, { color: colors.textFaint, fontFamily: fonts.bodySemibold }]}>
      {children}
    </Text>
  );
}

export function ErrorText({ message }: { message: string }) {
  const { colors, fonts } = useTheme();
  if (!message) return null;
  return (
    <Text role="alert" style={[styles.error, { color: colors.rose, fontFamily: fonts.bodySemibold }]}>
      {message}
    </Text>
  );
}

/* ---------- controls ---------- */

type BtnVariant = 'primary' | 'amber' | 'outline' | 'ghost' | 'danger' | 'dark';
type BtnSize = 'sm' | 'md' | 'lg';

export function Btn({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled = false,
  busy = false,
  block = false,
  icon,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: BtnVariant;
  size?: BtnSize;
  disabled?: boolean;
  busy?: boolean;
  block?: boolean;
  icon?: LucideIcon;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, fonts, theme } = useTheme();
  const off = disabled || busy;
  const bg =
    variant === 'primary'
      ? colors.accent
      : variant === 'amber'
        ? colors.coral
        : variant === 'danger'
          ? colors.rose
          : variant === 'dark'
            ? theme === 'dark'
              ? '#f5f5f7'
              : '#17171e'
            : 'transparent';
  const fg =
    variant === 'primary' || variant === 'amber' || variant === 'danger'
      ? '#ffffff'
      : variant === 'dark'
        ? theme === 'dark'
          ? '#171717'
          : '#fffdf6'
        : variant === 'outline'
          ? colors.text
          : colors.textSoft;
  const Icon = icon;
  const pad = size === 'sm' ? styles.btnSm : size === 'lg' ? styles.btnLg : styles.btnMd;
  const textSize = size === 'sm' ? 13 : size === 'lg' ? 16 : 15;
  const withShadow = variant === 'primary' || variant === 'amber';
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.btn,
        pad,
        {
          backgroundColor: bg,
          borderColor: variant === 'outline' ? colors.line : 'transparent',
          opacity: off ? 0.55 : pressed ? 0.85 : 1,
          shadowColor: variant === 'primary' ? '#4338ca' : '#d97706',
          alignSelf: block ? 'stretch' : 'flex-start',
        },
        withShadow && styles.btnShadow,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <View style={styles.btnContent}>
          {Icon ? <Icon size={textSize + 3} color={fg} /> : null}
          <Text style={[styles.btnText, { color: fg, fontSize: textSize, fontFamily: fonts.bodySemibold }]}>
            {title}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secure = false,
  multiline = false,
  keyboard = 'default',
  autoCap = 'sentences',
  editable = true,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  secure?: boolean;
  multiline?: boolean;
  keyboard?: 'default' | 'email-address';
  autoCap?: 'none' | 'sentences' | 'words' | 'characters';
  editable?: boolean;
}) {
  const { colors, fonts } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      {label ? (
        <Text style={[styles.fieldLabel, { color: colors.text, fontFamily: fonts.bodySemibold }]}>
          {label}
        </Text>
      ) : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textFaint}
        secureTextEntry={secure}
        multiline={multiline}
        keyboardType={keyboard}
        autoCapitalize={autoCap}
        autoCorrect={false}
        editable={editable}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[
          styles.input,
          {
            backgroundColor: colors.field,
            borderColor: focused ? colors.accent : colors.line,
            color: colors.text,
            fontFamily: fonts.body,
            opacity: editable ? 1 : 0.6,
          },
          focused && { borderWidth: 2 },
          multiline && styles.inputMultiline,
        ]}
      />
    </View>
  );
}

/** Web `.search-box`: pill search with icon. */
export function SearchBox({
  value,
  onChangeText,
  placeholder = 'Search…',
  onSubmit,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  onSubmit?: () => void;
}) {
  const { colors, fonts } = useTheme();
  return (
    <View style={[styles.searchBox, { backgroundColor: colors.surfaceTint }]}>
      <Search size={18} color={colors.textFaint} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textFaint}
        onSubmitEditing={onSubmit}
        returnKeyType="search"
        style={[styles.searchInput, { color: colors.text, fontFamily: fonts.body }]}
      />
    </View>
  );
}

/** Web `.filter-pill`: pill toggle, inverted when active. */
export function FilterPill({
  title,
  active,
  onPress,
}: {
  title: string;
  active: boolean;
  onPress: () => void;
}) {
  const { colors, fonts } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.filterPill,
        {
          borderColor: active ? colors.text : colors.line,
          backgroundColor: active ? colors.text : colors.surface,
        },
      ]}
    >
      <Text
        style={[
          styles.filterText,
          { color: active ? colors.bg : colors.textSoft, fontFamily: fonts.bodySemibold },
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}

export function SwitchRow({
  title,
  detail,
  value,
  onChange,
}: {
  title: string;
  detail: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const { colors, fonts } = useTheme();
  return (
    <Pressable
      onPress={() => onChange(!value)}
      style={[styles.switchRow, { borderColor: colors.line, backgroundColor: colors.bg }]}
    >
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.green, false: colors.line }}
      />
      <View style={styles.switchText}>
        <Text style={[styles.switchTitle, { color: colors.text, fontFamily: fonts.bodySemibold }]}>
          {title}
        </Text>
        {detail ? (
          <Text style={[styles.muted, { color: colors.textSoft, fontFamily: fonts.body }]}>
            {detail}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/* ---------- display ---------- */

export function Avatar({
  name,
  size = 44,
  color,
  uri,
}: {
  name: string;
  size?: number;
  color?: string;
  /** Photo URL — initials render until it resolves (or when absent). */
  uri?: string | null;
}) {
  const { colors, fonts } = useTheme();
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={{ width: size, height: size, borderRadius: size / 2 }}
      />
    );
  }
  const initial = (name.trim()[0] ?? '?').toUpperCase();
  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color ?? colors.accent,
        },
      ]}
    >
      <Text style={[styles.avatarText, { fontSize: size * 0.4, fontFamily: fonts.displayBold }]}>
        {initial}
      </Text>
    </View>
  );
}

type ChipTone = 'indigo' | 'coral' | 'green' | 'neutral' | 'default' | 'red';

export function Chip({ label, tone = 'default' }: { label: string; tone?: ChipTone }) {
  const { colors, fonts } = useTheme();
  const resolved = tone === 'default' ? 'indigo' : tone === 'red' ? 'coral' : tone;
  const bg =
    resolved === 'green'
      ? colors.greenSoft
      : resolved === 'coral'
        ? colors.coralSoft
        : resolved === 'neutral'
          ? colors.surfaceTint
          : colors.accentSoft;
  const fg =
    resolved === 'green'
      ? colors.green
      : resolved === 'coral'
        ? colors.coralDeep
        : resolved === 'neutral'
          ? colors.textSoft
          : colors.accentInk;
  return (
    <View
      style={[
        styles.chip,
        { backgroundColor: bg, borderColor: resolved === 'neutral' ? colors.line : 'transparent' },
      ]}
    >
      <Text style={[styles.chipText, { color: fg, fontFamily: fonts.bodySemibold }]}>{label}</Text>
    </View>
  );
}

export function EmptyState({
  title,
  detail,
  icon,
}: {
  title: string;
  detail?: string;
  icon?: LucideIcon;
}) {
  const { colors, fonts } = useTheme();
  const Icon = icon;
  return (
    <View style={styles.empty}>
      {Icon ? (
        <View style={[styles.emptyIcon, { backgroundColor: colors.surfaceTint }]}>
          <Icon size={26} color={colors.textFaint} />
        </View>
      ) : null}
      <Text
        style={[styles.h2, { color: colors.text, fontFamily: fonts.displayBold, textAlign: 'center' }]}
      >
        {title}
      </Text>
      {detail ? (
        <Text
          style={[
            styles.muted,
            { color: colors.textFaint, fontFamily: fonts.body, textAlign: 'center', marginTop: 6 },
          ]}
        >
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

export function LoadingView({ label = 'Loading…' }: { label?: string }) {
  const { colors, fonts } = useTheme();
  return (
    <View style={styles.centerFill}>
      <ActivityIndicator size="large" color={colors.accent} />
      <Text style={[styles.muted, { color: colors.textSoft, fontFamily: fonts.body, marginTop: 12 }]}>
        {label}
      </Text>
    </View>
  );
}

/* ---------- brand ---------- */

/** Web Logo: two interlocking rings (accent + coral) + wordmark. */
export function Logo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const { colors, fonts } = useTheme();
  const mark = size === 'lg' ? 40 : 30;
  const ring = size === 'lg' ? 25 : 19;
  const word = size === 'lg' ? 24 : 19;
  return (
    <View style={styles.logo}>
      <View style={[styles.logoMark, { width: mark, height: mark }]}>
        <View
          style={[
            styles.logoRing,
            {
              width: ring,
              height: ring,
              borderRadius: ring / 2,
              borderColor: colors.accent,
              left: 0,
              top: (mark - ring) / 2,
            },
          ]}
        />
        <View
          style={[
            styles.logoRing,
            {
              width: ring,
              height: ring,
              borderRadius: ring / 2,
              borderColor: colors.coral,
              right: 0,
              top: (mark - ring) / 2,
              opacity: 0.9,
            },
          ]}
        />
      </View>
      <Text style={[styles.logoWord, { fontSize: word, color: colors.text, fontFamily: fonts.displayBold }]}>
        ReConnect{' '}
        <Text style={{ color: colors.coralDeep, fontFamily: fonts.displayBold }}>AI</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1 },
  // Clearance for the floating tab bar overlay.
  scrollContent: { flexGrow: 1, paddingBottom: 120 },
  screenInner: { flex: 1 },
  padded: { padding: 16, gap: 12 },
  card: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
    gap: 10,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
    elevation: 1,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  divider: { height: 1, marginVertical: 4 },
  pageHead: { paddingHorizontal: 4, gap: 2, marginBottom: 2 },
  pageTitle: { fontSize: 22, letterSpacing: -0.3 },
  pageSub: { fontSize: 14, lineHeight: 20 },
  notice: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  noticeText: { flex: 1, fontSize: 13, lineHeight: 19 },
  h1: { fontSize: 26, letterSpacing: -0.3 },
  h2: { fontSize: 18 },
  p: { fontSize: 15, lineHeight: 22 },
  muted: { fontSize: 13, lineHeight: 19 },
  sectionLabel: { fontSize: 13 },
  error: { fontSize: 13 },
  btn: {
    borderRadius: 999,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnSm: { paddingVertical: 9, paddingHorizontal: 16 },
  btnMd: { paddingVertical: 13, paddingHorizontal: 22 },
  btnLg: { paddingVertical: 15, paddingHorizontal: 28 },
  btnShadow: {
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 4,
  },
  btnContent: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  btnText: { letterSpacing: 0.1 },
  field: { gap: 6 },
  fieldLabel: { fontSize: 13 },
  input: {
    borderWidth: 1.5,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  inputMultiline: { minHeight: 96, textAlignVertical: 'top' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 999,
    paddingVertical: 11,
    paddingHorizontal: 16,
  },
  searchInput: { flex: 1, fontSize: 15 },
  filterPill: { borderWidth: 1.5, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 16 },
  filterText: { fontSize: 13 },
  switchRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 14,
  },
  switchText: { flex: 1, gap: 4 },
  switchTitle: { fontSize: 15 },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff' },
  chip: {
    borderRadius: 999,
    paddingVertical: 5,
    paddingHorizontal: 11,
    alignSelf: 'flex-start',
    borderWidth: 1,
  },
  chipText: { fontSize: 12 },
  empty: { paddingVertical: 40, paddingHorizontal: 24, alignItems: 'center' },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  centerFill: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  logo: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logoMark: { position: 'relative' },
  logoRing: { position: 'absolute', borderWidth: 3.5 },
  logoWord: { letterSpacing: -0.2 },
});
