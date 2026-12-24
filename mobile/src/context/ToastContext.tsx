import { createContext, useCallback, useContext, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from './ThemeContext';

interface ToastValue {
  toast: (message: string) => void;
}

const ToastContext = createContext<ToastValue>({ toast: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const { colors, fonts } = useTheme();
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toast = useCallback((next: string) => {
    if (timer.current) clearTimeout(timer.current);
    setMessage(next);
    timer.current = setTimeout(() => setMessage(null), 3200);
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      <View style={styles.host}>
        {children}
        {message && (
          <View
            style={[styles.banner, { backgroundColor: colors.toastBg }]}
            pointerEvents="none"
          >
            <Text style={[styles.text, { color: colors.toastFg, fontFamily: fonts.bodySemibold }]}>
              {message}
            </Text>
          </View>
        )}
      </View>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastValue {
  return useContext(ToastContext);
}

const styles = StyleSheet.create({
  host: { flex: 1 },
  banner: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 32,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 6,
  },
  text: { fontSize: 14, textAlign: 'center' },
});
