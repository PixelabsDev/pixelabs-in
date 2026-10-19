import { useEffect, useState } from "react";
import { Sun, Moon, Monitor } from "lucide-react";
import { useTheme } from "@/lib/theme-context";
import { Button } from "@/components/ui/button";

export function ThemeToggle() {
  const { theme, cycle } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return (
      <Button
        variant="ghost"
        size="sm"
        aria-label="Theme"
        title="Theme"
        className="h-9 w-9 px-0"
        suppressHydrationWarning
      >
        <Monitor className="h-4 w-4" />
      </Button>
    );
  }

  const Icon = theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;
  const label =
    theme === "light"
      ? "Light theme (click for dark)"
      : theme === "dark"
        ? "Dark theme (click for system)"
        : "System theme (click for light)";

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={cycle}
      aria-label={label}
      title={label}
      className="h-9 w-9 px-0"
    >
      <Icon className="h-4 w-4" />
    </Button>
  );
}
