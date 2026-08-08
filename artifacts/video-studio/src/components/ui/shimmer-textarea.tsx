import * as React from 'react';
import { Textarea } from './textarea';
import { cn } from '@/lib/utils';

export const ShimmerTextarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<'textarea'>>(
  ({ className, placeholder, ...props }, ref) => {
    return (
      <div className="relative flex w-full">
        <Textarea
          ref={ref}
          className={cn(
            "peer bg-transparent relative z-10 placeholder:text-transparent dark:placeholder:text-transparent",
            className
          )}
          placeholder={placeholder || " "}
          {...props}
        />
        <span className="pointer-events-none absolute left-3 top-2 text-sm hidden peer-placeholder-shown:block peer-focus:hidden shimmer-text">
          {placeholder}
        </span>
      </div>
    );
  }
);
ShimmerTextarea.displayName = 'ShimmerTextarea';
