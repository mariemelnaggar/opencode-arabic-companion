#!/usr/bin/env node
import { Command } from "commander"

import { configLogger, loadConfig, type ConfigOverrides } from "./config.js"
import { discoverTarget } from "./discovery.js"
import { startCompanion } from "./start.js"
import { COMPANION_VERSION } from "./version.js"

const program = new Command()

program
  .name("oc-ar-companion")
  .description("رفيق OpenCode العربي: نافذة قراءة محلية للجلسات والرسائل، للقراءة فقط")
  .version(COMPANION_VERSION)

program
  .command("start", { isDefault: true })
  .description("تشغيل الخادم المحلي وفتح نافذة الرفيق")
  .option("-p, --port <port>", "منفذ الخادم المحلي (0 لاختيار منفذ حر)")
  .option("--no-open", "لا تفتح المتصفح تلقائيًا")
  .option("--server <url>", "عنوان خادم OpenCode المحلي (loopback فقط)")
  .option("--service-file <path>", "مسار ملف خدمة OpenCode service.json")
  .option("--log-level <level>", "debug | info | warn | error")
  .option("--ui-dir <path>", "مجلد واجهة الويب المبنية")
  .action(async (options: ConfigOverrides) => {
    const config = loadConfig(options)
    const logger = configLogger(config)
    const companion = await startCompanion(config, logger)
    let closing = false
    const shutdown = async (signal: string) => {
      if (closing) return
      closing = true
      logger.info("إيقاف الرفيق", { signal })
      await companion.close()
      process.exit(0)
    }
    process.on("SIGINT", () => void shutdown("SIGINT"))
    process.on("SIGTERM", () => void shutdown("SIGTERM"))
  })

program
  .command("doctor")
  .description("فحص الاتصال بخادم OpenCode المحلي دون تشغيل الواجهة")
  .option("--server <url>", "عنوان خادم OpenCode المحلي")
  .option("--service-file <path>", "مسار ملف خدمة OpenCode")
  .option("--log-level <level>", "debug | info | warn | error")
  .action(async (options: ConfigOverrides) => {
    const config = loadConfig({ ...options, open: false })
    const logger = configLogger(config)
    try {
      const target = await discoverTarget({
        serverUrl: config.serverUrl,
        password: config.password,
        serviceFile: config.serviceFile,
      })
      logger.info("تم العثور على خادم OpenCode", {
        url: target.url,
        version: target.info.version,
        compatibility: target.versionCheck.status,
      })
      if (target.versionCheck.message) logger.warn(target.versionCheck.message)
    } catch (error) {
      logger.error((error as Error).message)
      process.exitCode = 1
    }
  })

program.parseAsync(process.argv).catch((error: unknown) => {
  process.stderr.write(`${(error as Error).message}\n`)
  process.exitCode = 1
})
