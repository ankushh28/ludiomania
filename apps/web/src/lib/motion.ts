import { useSettings } from '@/store/settings';

/** What the player chose in the profile: follow their device setting, always calm, or always full animation. */
export type MotionPreference = 'system' | 'reduce' | 'full';

const deviceWantsLess = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** True when animations should be minimal: asked for in the profile, or by the device when the profile says "follow my device". */
export function isReducedMotion(preference: MotionPreference = useSettings.getState().motion): boolean {
  return preference === 'reduce' || (preference === 'system' && deviceWantsLess());
}
