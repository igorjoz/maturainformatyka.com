import { defaultKeymap, history, historyKeymap, indentLess, indentMore, indentWithTab } from '@codemirror/commands';
import { defaultHighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';

export function mountCodeEditor(editor: HTMLElement, textarea: HTMLTextAreaElement, language: Extension, signal: AbortSignal, onEdit: (text: string) => void) {
  const surface = editor.querySelector<HTMLElement>('[data-editor-surface]')!;
  const label = textarea.labels![0];
  const help = editor.querySelector<HTMLElement>('[data-editor-help]')!;
  const toolbar = editor.querySelector<HTMLElement>('[data-editor-indent]')!;
  const increase = toolbar.querySelector<HTMLButtonElement>('[data-editor-indent-more]')!;
  const decrease = toolbar.querySelector<HTMLButtonElement>('[data-editor-indent-less]')!;
  let restoring = false;
  const extensions: Extension[] = [
    language,
    EditorView.updateListener.of(update => {
      if (update.docChanged && !restoring) onEdit(update.state.doc.toString());
    }),
    syntaxHighlighting(defaultHighlightStyle),
    EditorState.tabSize.of(4),
    indentUnit.of('    '),
    history(),
    keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
    EditorView.domEventObservers({
      keydown(event, view) {
        // Escape can also be handled by the keymap when it clears a selection.
        if (event.key === 'Escape') view.setTabFocusMode(2000);
      },
    }),
    EditorState.changeFilter.of(change => change.newDoc.length <= textarea.maxLength),
    EditorView.contentAttributes.of({
      'aria-labelledby': label.id,
      'aria-describedby': help.id,
      spellcheck: 'false',
      autocapitalize: 'off',
      autocomplete: 'off',
      autocorrect: 'off',
    }),
  ];
  const view = new EditorView({ parent: surface, doc: textarea.value, extensions });

  label.addEventListener('click', event => {
    event.preventDefault();
    view.focus();
  }, { signal });
  // Keep the editor selection and on-screen keyboard active when pressing either button.
  toolbar.addEventListener('mousedown', event => event.preventDefault(), { signal });
  increase.addEventListener('click', () => {
    indentMore(view);
    view.focus();
  }, { signal });
  decrease.addEventListener('click', () => {
    indentLess(view);
    view.focus();
  }, { signal });

  textarea.hidden = true;
  surface.hidden = false;
  help.hidden = false;
  toolbar.hidden = false;

  return {
    read: () => view.state.doc.toString(),
    focus: () => view.focus(),
    replace(source: string) {
      if (source === view.state.doc.toString()) return;
      restoring = true;
      try {
        view.setState(EditorState.create({ doc: source, extensions }));
      } finally { restoring = false; }
    },
    destroy: () => view.destroy(),
  };
}
