/* Report dialog for ReConnect AI (native modal).
   Mirrors the web ReportModal: category picker + details, filed to user_reports. */

import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { createReport } from '../lib/db';
import type { UserReport } from '../lib/db';
import { useTheme } from '../context/ThemeContext';
import { Btn, ErrorText, H2, Muted, errMessage } from './ui';

const CATEGORIES: { value: UserReport['category']; label: string }[] = [
  { value: 'impersonation', label: 'Impersonation' },
  { value: 'scam', label: 'Scam or fraud' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'suspicious_message', label: 'Suspicious message' },
  { value: 'unauthorized_photo', label: 'Unauthorized photo' },
];

export interface ReportTarget {
  type: UserReport['target_type'];
  id: string;
  name: string;
}

export function ReportDialog({
  target,
  onClose,
  onFiled,
}: {
  target: ReportTarget | null;
  onClose: () => void;
  onFiled: () => void;
}) {
  const { colors } = useTheme();
  const [category, setCategory] = useState<UserReport['category']>('scam');
  const [details, setDetails] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!target) return;
    setError('');
    setBusy(true);
    try {
      await createReport({
        target_type: target.type,
        target_id: target.id,
        category,
        details: details.trim(),
      });
      setDetails('');
      onFiled();
      onClose();
    } catch (err) {
      setError(errMessage(err, 'Could not file that report.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={target !== null} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={(e) => e.stopPropagation()}
        >
          <H2>Report {target?.name ?? 'this'}</H2>
          <Muted>Moderators review every report. False reports may limit your account.</Muted>
          {CATEGORIES.map((c) => (
            <Pressable
              key={c.value}
              onPress={() => setCategory(c.value)}
              style={[
                styles.option,
                {
                  borderColor: category === c.value ? colors.primary : colors.border,
                  backgroundColor: category === c.value ? colors.primary + '14' : 'transparent',
                },
              ]}
            >
              <Text style={[styles.optionText, { color: colors.text }]}>{c.label}</Text>
            </Pressable>
          ))}
          <TextInput
            value={details}
            onChangeText={setDetails}
            placeholder="What happened? (optional)"
            placeholderTextColor={colors.muted}
            multiline
            style={[
              styles.details,
              { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text },
            ]}
          />
          <ErrorText message={error} />
          <Btn title="File report" onPress={submit} busy={busy} variant="danger" />
          <Btn title="Cancel" onPress={onClose} variant="ghost" />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 10, maxHeight: '90%' },
  option: { borderWidth: 1, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12 },
  optionText: { fontSize: 14, fontWeight: '600' },
  details: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    minHeight: 72,
    textAlignVertical: 'top',
  },
});
