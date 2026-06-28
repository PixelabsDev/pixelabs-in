import { Sun, Moon, Monitor } from "lucide-react";
import { useTheme } from "@/lib/theme";
import { Button } from "@/components/ui/button";

export function ThemeToggle() {
  const { theme, cycle } = useTheme();
  const Icon = theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;
  const label =
    theme === "light" ? "Light theme (click for dark)"
    : theme === "dark" ? "Dark theme (click for system)"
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
