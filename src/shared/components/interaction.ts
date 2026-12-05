/**
 * Pressable state as delivered at runtime. React Native Web adds `hovered` for pointer
 * devices; native platforms never set it, so hover styles are simply skipped there.
 */
export interface InteractionState {
  pressed: boolean;
  hovered?: boolean;
}
