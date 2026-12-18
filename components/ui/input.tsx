"use client";

import { forwardRef, InputHTMLAttributes, useEffect, useId, useState } from "react";
import { cn } from "@/lib/utils";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, id, type, ...props }, ref) => {
    const generatedId = useId();
    const inputId = id || props.name || generatedId;
    const [visible, setVisible] = useState(false);
    const isPassword = type === 'password';
    useEffect(() => { if (props.value === '' || !isPassword) setVisible(false); }, [props.value, isPassword]);
    return (
      <div className="space-y-1">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-sm font-medium text-gray-700 dark:text-gray-300"
          >
            {label}
          </label>
        )}
        <div className="relative">
          <input
            type={isPassword && visible ? "text" : type}
            ref={ref}
            id={inputId}
            className={cn(
              "block w-full rounded-xl border px-4 py-3 text-sm transition-colors",
              "border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800",
              "text-gray-900 dark:text-white placeholder-gray-400",
              "focus:border-blue-500 focus:ring-2 focus:ring-blue-500 focus:ring-opacity-50",
              error && "border-red-500",
              isPassword && "pr-20",
              className
            )}
            {...props}
          />
          {isPassword && <button
            type="button"
            aria-label={`${visible ? 'Hide' : 'Show'} ${label?.toLowerCase() || 'password'}`}
            aria-controls={inputId}
            aria-pressed={visible}
            disabled={props.disabled}
            className="absolute inset-y-0 right-1 min-w-16 px-3 text-xs font-medium text-gray-600 rounded-lg hover:text-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
            onClick={() => setVisible(current => !current)}
          >{visible ? 'Hide' : 'Show'}</button>}
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    );
  }
);

Input.displayName = "Input";
