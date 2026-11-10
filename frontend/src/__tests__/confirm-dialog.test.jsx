// Audit U1: actions that can never be undone ask first, in one accessible dialog.
import { afterEach, expect, test } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { useState } from 'react';
import { Button, useConfirm } from '../components/ui.jsx';

afterEach(cleanup);

function Demo() {
  const [confirm, dialog] = useConfirm();
  const [answer, setAnswer] = useState('none');
  return (
    <main>
      <Button onClick={async () => setAnswer(String(await confirm({ title: 'Award the contract?', body: 'The award is locked.', confirmLabel: 'Award' })))}>Award</Button>
      <p>Answer: {answer}</p>
      {dialog}
    </main>
  );
}

const opener = () => screen.getByRole('button', { name: 'Award' });

test('says what will happen and that it is permanent; focus starts on Cancel', async () => {
  render(<Demo />);
  fireEvent.click(opener());
  const dialog = await screen.findByRole('alertdialog', { name: 'Award the contract?' });
  expect(dialog).toHaveAttribute('aria-modal', 'true');
  expect(dialog).toHaveTextContent('The award is locked.');
  expect(dialog).toHaveTextContent('This is permanent and cannot be undone.');
  expect(document.activeElement).toHaveTextContent('Cancel');
  const result = await axe.run(document.body, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
  expect(result.violations.map((v) => v.id)).toEqual([]);
});

test('Escape cancels and focus returns to the button that opened it', async () => {
  render(<Demo />);
  opener().focus();
  fireEvent.click(opener());
  await screen.findByRole('alertdialog');
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(await screen.findByText('Answer: false')).toBeInTheDocument();
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  expect(document.activeElement).toBe(opener());
});

test('Tab stays inside the dialog', async () => {
  render(<Demo />);
  fireEvent.click(opener());
  const dialog = await screen.findByRole('alertdialog');
  const [cancel, confirm] = [...dialog.querySelectorAll('button')];
  confirm.focus();
  fireEvent.keyDown(document, { key: 'Tab' });
  expect(document.activeElement).toBe(cancel);
  fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(confirm);
});

test('only the confirm button goes ahead', async () => {
  render(<Demo />);
  fireEvent.click(opener());
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
  expect(await screen.findByText('Answer: false')).toBeInTheDocument();
  fireEvent.click(opener());
  const dialog = await screen.findByRole('alertdialog');
  fireEvent.click(dialog.querySelectorAll('button')[1]);
  expect(await screen.findByText('Answer: true')).toBeInTheDocument();
});
