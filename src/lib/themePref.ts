// Light, Dark or System: which colours Orbit uses (Us → Appearance). Read before the first frame.
import { applyStartupSetting, readStartupSetting } from './startupSetting';

export type ThemePref = 'light' | 'dark' | 'system';
export const DEFAULT_THEME: ThemePref = 'light';

export const readThemePref = (): ThemePref => readStartupSetting<ThemePref>('theme', ['light', 'dark', 'system'], DEFAULT_THEME);
export const applyThemePref = (pref: ThemePref) => applyStartupSetting('theme', pref);
