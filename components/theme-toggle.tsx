/**
 * 明暗开关。点击由 layout 里的内联脚本处理（事件委托），不依赖 React 水合，
 * 所以即使开发服务的热更新连接被拦，按钮也照样能用。滑块位置由 CSS 按 html.dark 决定。
 * aria-checked 和「切换为深色/浅色」由同一段脚本在载入和切换后写上。
 */
export function ThemeToggle() {
  return (
    <button
      type="button"
      className="theme-switch"
      data-theme-toggle
      role="switch"
      aria-checked="false"
      aria-label="切换为深色"
    >
      <span className="theme-switch-track" aria-hidden="true">
        <span className="theme-switch-thumb" />
      </span>
    </button>
  );
}
