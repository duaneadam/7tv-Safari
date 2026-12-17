import type { BridgeCommand, BridgeReplyErrorReason } from '../shared/bridge-protocol';
import type { ChatInputControllerInstance } from './reader';

export type CommandResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: BridgeReplyErrorReason };

export function executeCommand(
  cmd: BridgeCommand,
  inputCtrl: ChatInputControllerInstance | null,
): CommandResult {
  try {
    switch (cmd.k) {
      case 'insert': {
        if (inputCtrl === null) {
          return { ok: false, reason: 'input-not-found' };
        }
        const autocompleteRef =
          inputCtrl.autocompleteInputRef ?? inputCtrl.props?.autocompleteInputRef ?? null;
        if (
          autocompleteRef === null ||
          typeof autocompleteRef.getValue !== 'function' ||
          typeof autocompleteRef.setValue !== 'function'
        ) {
          return { ok: false, reason: 'input-not-found' };
        }

        const rawCurrent = autocompleteRef.getValue();
        const current = typeof rawCurrent === 'string' ? rawCurrent : '';
        const prefix = current.length > 0 && !/\s$/.test(current) ? `${current} ` : current;
        autocompleteRef.setValue(`${prefix}${cmd.text} `);

        const chatInputRef = inputCtrl.chatInputRef ?? inputCtrl.props?.chatInputRef ?? null;
        chatInputRef?.focus?.();
        return { ok: true };
      }

      case 'open-gifs': {
        if (inputCtrl === null) {
          return { ok: false, reason: 'picker-not-found' };
        }
        const showPicker =
          typeof inputCtrl.showEmotePicker === 'function'
            ? inputCtrl.showEmotePicker.bind(inputCtrl)
            : typeof inputCtrl.props?.showEmotePicker === 'function'
              ? inputCtrl.props.showEmotePicker.bind(inputCtrl.props)
              : null;

        if (showPicker === null) {
          return { ok: false, reason: 'picker-not-found' };
        }

        if (typeof inputCtrl.closeBitsCard === 'function') {
          inputCtrl.closeBitsCard();
        } else {
          inputCtrl.props?.closeBitsCard?.();
        }
        inputCtrl.props?.clearMenus?.();

        try {
          showPicker('GIFS');
          return { ok: true };
        } catch {
          return { ok: false, reason: 'picker-not-found' };
        }
      }

      case 'close-native-menus': {
        if (inputCtrl === null) {
          return { ok: true };
        }
        inputCtrl.closeEmotePicker?.();
        if (
          inputCtrl.props?.closeEmotePicker &&
          inputCtrl.props.closeEmotePicker !== inputCtrl.closeEmotePicker
        ) {
          inputCtrl.props.closeEmotePicker();
        }
        if (typeof inputCtrl.closeBitsCard === 'function') {
          inputCtrl.closeBitsCard();
        } else {
          inputCtrl.props?.closeBitsCard?.();
        }
        inputCtrl.props?.clearMenus?.();
        return { ok: true };
      }
    }
  } catch {
    return { ok: false, reason: 'threw' };
  }
}
