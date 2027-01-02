import React from 'react'
import Link from 'next/link'
import styles from './Button.module.css'
import type { ButtonSize, ButtonVariant } from './Button'

export interface LinkButtonProps extends React.ComponentProps<typeof Link> {
  variant?: ButtonVariant
  size?: ButtonSize
}

export function LinkButton({
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...props
}: LinkButtonProps) {
  const classes = [styles.button, styles[variant], styles[size]]
  if (className) classes.push(className)

  return (
    <Link className={classes.join(' ')} {...props}>
      {children}
    </Link>
  )
}
