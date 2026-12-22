import { hapticFeedback } from '@tma.js/sdk-react';
import { type PresetName, vibrate } from './vibrate';

type ImpactStyle = 'soft' | 'medium';

const IMPACT_VIBRATIONS: Readonly<Record<ImpactStyle, number | PresetName>> = {
  soft: 'toggle',
  medium: 30,
};

export function hapticImpact(style: ImpactStyle): void {
  if (hapticFeedback.impactOccurred.isAvailable()) {
    hapticFeedback.impactOccurred(style);
    return;
  }
  vibrate(IMPACT_VIBRATIONS[style]);
}

export function hapticSuccess(): void {
  if (hapticFeedback.notificationOccurred.isAvailable()) {
    hapticFeedback.notificationOccurred('success');
    return;
  }
  vibrate('success');
}
