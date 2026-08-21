/**
 * ModelSelector — AI Elements-style searchable command palette for selecting
 * AI models. Fetches models live from the provider's /models endpoint when
 * available, falls back to curated lists from llmProviders.ts.
 */
import { Check, Loader2 } from "lucide-react";
import { memo, useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { PROVIDER_MODELS } from "@/lib/llmProviders";
import * as engineService from "@/services/engine";

/** Provider logo from models.dev. Falls back to a generic icon if the
 *  logo doesn't exist. */
function ProviderLogo({ provider, className }: { provider: string; className?: string }) {
  return (
    <img
      src={`https://models.dev/logos/${provider}.svg`}
      alt={`${provider} logo`}
      className={cn("size-3 dark:invert", className)}
      height={12}
      width={12}
      onError={(e) => {
        (e.target as HTMLImageElement).style.display = "none";
      }}
    />
  );
}

interface ModelItemProps {
  model: string;
  provider: string;
  selectedModel: string;
  onSelect: (id: string) => void;
}

const ModelItem = memo(({ model, provider, selectedModel, onSelect }: ModelItemProps) => {
  const handleSelect = useCallback(() => onSelect(model), [onSelect, model]);
  return (
    <CommandItem key={model} value={model} onSelect={handleSelect}>
      <ProviderLogo provider={provider} />
      <span className="flex-1 truncate">{model}</span>
      <Check
        className={cn(
          "ml-auto size-4 shrink-0",
          selectedModel === model ? "opacity-100" : "opacity-0",
        )}
      />
    </CommandItem>
  );
});
ModelItem.displayName = "ModelItem";

interface ModelSelectorProps {
  provider: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

export function ModelSelector({ provider, value, onChange, disabled }: ModelSelectorProps) {
  const [open, setOpen] = useState(false);
  const [liveModels, setLiveModels] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const providerSlug = provider === "openai_compat" ? "openai" : provider;

  // Fetch models from provider when dialog opens
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    engineService
      .listLlmModels()
      .then((models) => {
        if (cancelled) return;
        setLiveModels(models.map((m) => m.id));
      })
      .catch(() => {
        // Fallback to static list
        if (!cancelled) setLiveModels([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, provider]);

  // Use live models if available, otherwise fall back to curated list
  const models = liveModels.length > 0 ? liveModels : (PROVIDER_MODELS[provider] ?? []);

  const handleSelect = useCallback(
    (id: string) => {
      onChange(id);
      setOpen(false);
    },
    [onChange],
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full justify-start gap-2 font-normal"
          disabled={disabled}
        >
          {value ? (
            <>
              <ProviderLogo provider={providerSlug} />
              <span className="truncate">{value}</span>
            </>
          ) : (
            <span className="text-muted-foreground">Select a model...</span>
          )}
        </Button>
      </DialogTrigger>
      <DialogContent className="p-0 overflow-hidden max-w-md">
        <DialogTitle className="sr-only">Select a model</DialogTitle>
        <Command>
          <CommandInput
            placeholder="Search or type a model name..."
            onValueChange={(v) => {
              if (v && !models.includes(v)) {
                onChange(v);
              }
            }}
          />
          <CommandList>
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Fetching models from {provider}...
              </div>
            ) : (
              <>
                <CommandEmpty>
                  <span className="text-muted-foreground text-sm">
                    No model found. Press Enter to use a custom name.
                  </span>
                </CommandEmpty>
                {models.length > 0 && (
                  <CommandGroup
                    heading={
                      liveModels.length > 0
                        ? `${models.length} models from ${provider}`
                        : `Popular ${provider} models`
                    }
                  >
                    {models.map((model) => (
                      <ModelItem
                        key={model}
                        model={model}
                        provider={providerSlug}
                        selectedModel={value}
                        onSelect={handleSelect}
                      />
                    ))}
                  </CommandGroup>
                )}
              </>
            )}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
