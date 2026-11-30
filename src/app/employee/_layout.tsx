import { Tabs } from 'expo-router/js-tabs';

import { BottomTabBar, tabIcon } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';

export default function EmployeeTabsLayout() {
  const { t } = useTranslation();
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <BottomTabBar {...props} />}>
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
