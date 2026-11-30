import { Icon, type IconName } from '../Icon';

/** Builds a `tabBarIcon` option that swaps between outline (inactive) and filled (active) icons. */
export function tabIcon(inactive: IconName, active: IconName) {
  function TabIcon({ focused, color, size }: { focused: boolean; color: unknown; size: number }) {
    return (
      <Icon
        name={focused ? active : inactive}
        size={size}
        color={typeof color === 'string' ? color : undefined}
      />
    );
  }
  return TabIcon;
}
