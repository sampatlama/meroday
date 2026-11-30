import { router } from 'expo-router';

import { EmptyState, Screen } from '@/shared/components';

export default function NotFoundScreen() {
  return (
    <Screen centered edges={['top', 'bottom']}>
      <EmptyState
        icon="help-circle-outline"
        title="Page not found"
        message="This screen does not exist."
        action={{ label: 'Go to start', onPress: () => router.replace('/') }}
      />
    </Screen>
  );
}
