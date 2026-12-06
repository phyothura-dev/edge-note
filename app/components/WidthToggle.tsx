import { MoveHorizontal, Check } from "lucide-react";
import {
    CONTENT_WIDTH_OPTIONS,
    type ContentWidth,
    useContentWidth,
} from "../hooks/useContentWidth";
import { Button } from "./ui/Button";
import { DropdownItem, DropdownMenu } from "./ui/DropdownMenu";

interface WidthToggleProps {
    defaultWidth?: ContentWidth;
}

export function WidthToggle({ defaultWidth = "standard" }: WidthToggleProps) {
    const { width, setWidth } = useContentWidth(defaultWidth);

    return (
        <div className="hidden md:inline-block">
            <DropdownMenu
                trigger={
                    <Button variant="icon" title="Adjust screen width">
                        <MoveHorizontal className="h-5 w-5" />
                    </Button>
                }
            >
                <div className="px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-on-surface-variant/70">
                    Screen Width
                </div>
                {(Object.keys(CONTENT_WIDTH_OPTIONS) as ContentWidth[]).map((key) => {
                    const option = CONTENT_WIDTH_OPTIONS[key];
                    const isSelected = width === key;
                    return (
                        <DropdownItem
                            key={key}
                            onClick={() => setWidth(key)}
                            className={
                                isSelected
                                    ? "bg-primary-container hover:bg-primary-container/80 text-primary"
                                    : ""
                            }
                        >
                            <div className="flex items-center justify-between w-full gap-4">
                                <div className="flex flex-col">
                                    <span className="font-medium">{option.label}</span>
                                    <span className="text-[11px] opacity-70">
                                        {option.description}
                                    </span>
                                </div>
                                {isSelected && <Check className="h-4 w-4 shrink-0" />}
                            </div>
                        </DropdownItem>
                    );
                })}
            </DropdownMenu>
        </div>
    );
}
