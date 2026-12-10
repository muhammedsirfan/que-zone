'use client';

import { useState } from 'react';
import { useStrings } from '@/components/app/vocabulary';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog';

/**
 * Asks before an action that is hard to undo (Q128). Controlled by `open`, so a form can open it after its own
 * checks; or give `trigger` text for a plain button that opens it.
 */
export function ConfirmDialog({
  title,
  body,
  confirm,
  onConfirm,
  open: controlledOpen,
  onOpenChange,
  trigger,
  triggerClassName = 'h-11 px-0 text-primary',
  disabled,
  destructive = true,
}: {
  title: string;
  body?: string;
  /** The words on the button that does it, e.g. "Yes, switch it off". */
  confirm: string;
  onConfirm: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: string;
  triggerClassName?: string;
  disabled?: boolean;
  destructive?: boolean;
}) {
  const STRINGS = useStrings();
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlledOpen ?? ownOpen;
  const setOpen = onOpenChange ?? setOwnOpen;
  return (
    <>
      {trigger ? (
        <Button
          type="button"
          variant="link"
          className={triggerClassName}
          disabled={disabled}
          onClick={() => setOpen(true)}
        >
          {trigger}
        </Button>
      ) : null}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent role="alertdialog" showCloseButton={false}>
          <DialogTitle>{title}</DialogTitle>
          {body ? (
            <DialogDescription>{body}</DialogDescription>
          ) : (
            <DialogDescription className="sr-only">{title}</DialogDescription>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" className="h-11" onClick={() => setOpen(false)}>
              {STRINGS.confirm.cancel}
            </Button>
            <Button
              type="button"
              variant={destructive ? 'destructive' : 'default'}
              className="h-11"
              disabled={disabled}
              onClick={() => {
                setOpen(false);
                onConfirm();
              }}
            >
              {confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
