import { Tabs } from 'expo-router/js-tabs';

import { useCalendarAutoSync } from '@/features/calendar';
import { BottomTabBar, tabIcon } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { useIsWideLayout } from '@/shared/theme';

export default function EmployeeTabsLayout() {
  const { t } = useTranslation();
  // Wide screens get a sidebar instead of the bottom tab bar.
  const wide = useIsWideLayout();
  // Keeps exported calendar events in step with schedule changes (when the user enabled it).
  useCalendarAutoSync();
  return (
    <Tabs
      screenOptions={{ headerShown: false, tabBarPosition: wide ? 'left' : 'bottom' }}
      tabBar={(props) => <BottomTabBar {...props} />}
    >
      <Tabs.Screen
        name="home"
        options={{ title: t('tabs.employee.home'), tabBarIcon: tabIcon('home-outline', 'home') }}
      />
      <Tabs.Screen
        name="shifts"
        options={{ title: t('tabs.employee.shifts'), tabBarIcon: tabIcon('time-outline', 'time') }}
      />
      <Tabs.Screen
        name="statistics"
        options={{
          title: t('tabs.employee.statistics'),
          tabBarIcon: tabIcon('stats-chart-outline', 'stats-chart'),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabs.employee.profile'),
          tabBarIcon: tabIcon('person-circle-outline', 'person-circle'),
        }}
      />
    </Tabs>
  );
}
