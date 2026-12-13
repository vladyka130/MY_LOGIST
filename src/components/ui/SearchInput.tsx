import React from "react";
import { Search } from "lucide-react";
import { Input } from "./Input";

export interface SearchInputProps {
  value: string;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  placeholder: string;
  ariaLabel: string;
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  ariaLabel,
}: SearchInputProps) {
  return (
    <Input
      pill
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      aria-label={ariaLabel}
      leftIcon={<Search className="w-4 h-4" />}
    />
  );
}