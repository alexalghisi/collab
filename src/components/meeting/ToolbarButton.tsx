import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme';
import type { IconName } from '../ui/icons';

export interface ToolbarButtonProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** Highlighted (e.g. panel open, hand raised). */
  active?: boolean;
  /** Red background for destructive or "off" states. */
  danger?: boolean;
  disabled?: boolean;
  badge?: number;
  dense?: boolean;
}

export function ToolbarButton({
  icon,
  label,
  onPress,
  active = false,
  danger = false,
  disabled = false,
  badge = 0,
  dense = false,
}: ToolbarButtonProps) {
  return (
    <Pressable
      style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
        styles.button,
        dense && styles.buttonDense,
        (hovered || pressed) && !disabled && styles.buttonHover,
        disabled && styles.disabled,
      ]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      {...({ title: label } as object)}
    >
      <View
        style={[
          styles.iconWrap,
          dense && styles.iconDense,
          active && styles.iconActive,
          danger && styles.iconDanger,
        ]}
      >
        <Ionicons name={icon} size={20} color={colors.text} />
        {badge > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
          </View>
        )}
      </View>
      {!dense && (
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    gap: 4,
    width: 64,
    paddingVertical: 4,
    borderRadius: 12,
  },
  buttonDense: {
    width: 44,
    paddingVertical: 2,
  },
  iconDense: {
    width: 40,
    height: 40,
    borderRadius: 12,
  },
  buttonHover: {
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  disabled: {
    opacity: 0.4,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceRaised,
  },
  iconActive: {
    backgroundColor: colors.primary,
  },
  iconDanger: {
    backgroundColor: colors.danger,
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.danger,
  },
  badgeText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: '700',
  },
  label: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '500',
  },
});
