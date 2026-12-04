import { useState } from "react";
import type { TextareaHTMLAttributes } from "react";
import { useAppSelector } from "../../App/hooks";

interface FormTextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  mode?: string;
  labelCustomStyle?: string;
  inputCustomStyle?: string;
  labelcustomstyle?: string;
  inputcustomstyle?: string;
}

const AdminTextAreaInput = ({
  label,
  mode,
  labelCustomStyle,
  inputCustomStyle,
  labelcustomstyle,
  inputcustomstyle,
  className,
  onChange,
  onFocus,
  onBlur,
  readOnly,
  id,
  name,
  cols = 30,
  rows = 10,
  ...inputProps
}: FormTextAreaProps) => {
  const [focused, setFocused] = useState(false);

  const { form } = useAppSelector((state) => state.admin);

  const isFixed = mode === "detail" && form.fieldMode === "fixed";

  const inputId = id || name;

  const labelStyle = labelCustomStyle ?? labelcustomstyle ?? "";

  const inputStyle = inputCustomStyle ?? inputcustomstyle ?? "";

  return (
    <div className="flex flex-col gap-[8px] items-start">
      {label && (
        <label
          htmlFor={inputId}
          className={`font-Manrope font-bold text-[16px] sm:text-[24px] leading-[33px] text-center text-[#01248c] capitalize ${labelStyle}`}
        >
          {label}
        </label>
      )}

      <textarea
        {...inputProps}
        id={inputId}
        name={name}
        cols={cols}
        rows={rows}
        onChange={onChange}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        data-focused={focused.toString()}
        readOnly={Boolean(readOnly || isFixed)}
        className={`py-[18px] pl-[20px] bg-[#f2f4f7] rounded-[8px] self-stretch font-Manrope text-[14px] leading-[19px] text-[rgba(0,0,0,0.5)] ${inputStyle} ${className ?? ""}`}
      />
    </div>
  );
};

export default AdminTextAreaInput;
