declare module '@deepseek-ai/dsh-client-ui-primitives' {
  import type {
    ButtonHTMLAttributes,
    ForwardRefExoticComponent,
    JSX,
    KeyboardEventHandler,
    ReactElement,
    ReactNode,
    RefAttributes,
    RefObject,
  } from 'react';

  export interface IconProps {
    size?: number;
    className?: string;
    'aria-hidden'?: boolean | 'true' | 'false';
  }

  export type IconComponent = (props: IconProps) => JSX.Element;

  export const IconChevronRightOutlineRegular: IconComponent;
  export const IconClockOutlineRegular: IconComponent;
  export const IconGaugeOutlineMedium: IconComponent;
  export const IconGaugeOutlineRegular: IconComponent;
  export const IconRefreshOutlineRegular: IconComponent;
  export const IconWarningOutlineRegular: IconComponent;

  export type ButtonVariant = 'primary' | 'ghost' | 'outline' | 'toolbar';

  export const Button: ForwardRefExoticComponent<
    {
      variant?: ButtonVariant;
      size?: 'md' | 'sm';
      icon?: ReactNode;
      className?: string | undefined;
      children?: ReactNode;
    } & ButtonHTMLAttributes<HTMLButtonElement> &
      RefAttributes<HTMLButtonElement>
  >;

  export function Pill(
    props: {
      active?: boolean;
      className?: string | undefined;
      children?: ReactNode;
    } & ButtonHTMLAttributes<HTMLButtonElement>,
  ): JSX.Element;

  export interface SegmentedControlOption<Value extends string = string> {
    value: Value;
    label: string;
    disabled?: boolean;
    title?: string;
  }

  export function SegmentedControl<Value extends string>(props: {
    id: string;
    value: Value;
    options: readonly SegmentedControlOption<Value>[];
    onChange: (next: Value) => void;
    label: string;
    disabled?: boolean;
    className?: string | undefined;
  }): JSX.Element;

  export type TagTone =
    | 'outline'
    | 'solid'
    | 'neutral'
    | 'quiet'
    | 'success'
    | 'info'
    | 'warning'
    | 'danger';

  export function Tag(props: {
    tone?: TagTone;
    className?: string | undefined;
    children?: ReactNode;
  }): JSX.Element;

  export function HoverCard(
    props: {
      anchor: ReactNode;
      inline?: boolean;
      fitContent?: boolean;
      content: ReactNode;
      openDelayMs?: number;
      disabled?: boolean;
      grouped?: boolean;
      variant?: 'compact' | 'preview';
      widthAnchorRef?: RefObject<HTMLElement | null>;
    } & (
      | { copyText?: string | undefined; copyLabel: string; copiedLabel: string }
      | { copyText?: undefined; copyLabel?: string; copiedLabel?: string }
    ),
  ): JSX.Element;

  export interface ModalProps {
    open: boolean;
    onClose: () => void;
    title: ReactNode;
    closeLabel: string;
    description?: ReactNode;
    children?: ReactNode;
    footer?: ReactNode;
    className?: string;
    contentClassName?: string;
    onKeyDownCapture?: KeyboardEventHandler<HTMLDivElement>;
    tone?: 'default' | 'warning' | 'danger';
  }
  export function Modal(props: ModalProps): JSX.Element;

  export function Tooltip(props: {
    label: string | (() => string);
    side?: 'top' | 'bottom' | 'left' | 'right';
    align?: 'center' | 'end';
    delayMs?: number;
    portal?: boolean;
    maxWidth?: number;
    disabled?: boolean;
    children: ReactElement;
  }): JSX.Element;
}
