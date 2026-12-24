// 하나를 고르거나 켜고 끄는 알약 버튼. 선택 상태를 보조기기에도 알린다.
export function Chip({
  active,
  ...props
}: React.ComponentProps<"button"> & { active: boolean }) {
  return (
    <button
      aria-pressed={active}
      className={active ? "chip-active" : "chip"}
      type="button"
      {...props}
    />
  );
}
