import * as React from 'react';
import { Input } from './input';
import { cn } from '@/lib/utils';

export const ShimmerInput = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(
  ({ className, placeholder, ...props }, ref) => {
    return (
      <div className="relative flex items-center w-full">
        <Input
          ref={ref}
          className={cn(
            "peer bg-transparent relative z-10 placeholder:text-transparent dark:placeholder:text-transparent",
            className
          )}
          placeholder={placeholder || " "}
          {...props}
        />
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm hidden peer-placeholder-shown:block peer-focus:hidden shimmer-text">
          {placeholder}
        </span>
      </div>
    );
  }
);
ShimmerInput.displayName = 'ShimmerInput';
