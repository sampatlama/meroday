import { Tabs } from 'expo-router/js-tabs';

import { BottomTabBar, tabIcon } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { useIsWideLayout } from '@/shared/theme';

export default function ManagerTabsLayout() {
  const { t } = useTranslation();
  // Wide screens get a sidebar instead of the bottom tab bar.
  const wide = useIsWideLayout();
  return (
    <Tabs
      screenOptions={{ headerShown: false, tabBarPosition: wide ? 'left' : 'bottom' }}
      tabBar={(props) => <BottomTabBar {...props} />}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          title: t('tabs.manager.dashboard'),
          tabBarIcon: tabIcon('grid-outline', 'grid'),
        }}
      />
      <Tabs.Screen
        name="schedule"
        options={{
          title: t('tabs.manager.schedule'),
          tabBarIcon: tabIcon('calendar-outline', 'calendar'),
        }}
      />
      <Tabs.Screen
        name="employees"
        options={{
          title: t('tabs.manager.employees'),
          tabBarIcon: tabIcon('people-outline', 'people'),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabs.manager.profile'),
          tabBarIcon: tabIcon('person-circle-outline', 'person-circle'),
        }}
      />
    </Tabs>
  );
}
