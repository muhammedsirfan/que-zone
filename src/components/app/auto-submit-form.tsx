'use client';

/**
 * A GET filter form that applies a choice at once: changing a dropdown sends the form, so no "Show" press is
 * needed. Typing in a search box still waits for Enter or the button.
 */
export function AutoSubmitForm(props: React.ComponentProps<'form'>) {
  return (
    <form
      {...props}
      onChange={(event) => {
        if (event.target instanceof HTMLSelectElement) event.currentTarget.requestSubmit();
      }}
    />
  );
}
