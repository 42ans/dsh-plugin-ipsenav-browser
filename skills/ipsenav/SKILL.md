---
name: ipsenav
description: 提供使用 Ipsenav 浏览器工具访问和操作网页、观察页面状态、核对结果与排查问题的方法。
---

# 使用 Ipsenav 浏览器工具

用户调用 `ipsenav` 技能时，要求本次任务使用 Ipsenav 浏览器工具完成网页相关操作，不要改用内置 web_fetch、web_search 或其他浏览器自动化替代。

当前会话已经注入 Ipsenav 工具的入口和大致用法。完整说明书由 `ipsenav_manual` 按章节提供：无参数调用返回目录，章节通过 `section` 指定。第一次使用涉及 `start` 与 `tools`，profile、配置或工作区文件的问题涉及 `storage`。
