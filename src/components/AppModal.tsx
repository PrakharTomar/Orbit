// React Native's Modal, plus one thing: while it's open, swiping sideways doesn't switch tabs underneath
// it. (Touches inside a pop-up still pass through the tabs' swipe detector, because React sends them up
// through the components that opened it.) Use this instead of importing Modal from react-native.
import React, { useEffect } from 'react';
import { Modal as RNModal, ModalProps } from 'react-native';

let open = 0;
/** True while any pop-up window is open. */
export const popupOpen = () => open > 0;

export function Modal(props: ModalProps) {
  const visible = props.visible !== false;
  useEffect(() => {
    if (!visible) return;
    open += 1;
    return () => {
      open -= 1;
    };
  }, [visible]);
  return <RNModal {...props} />;
}
