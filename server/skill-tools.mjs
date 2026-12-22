import { RequestError } from './store.mjs'
import { text, validateSkills } from './validation.mjs'

export function changeSkills(skills, action, args) {
  const name = text(args.name, '技能名称', 60)
  const match = skills.findIndex((skill) => skill.name === name)
  if (action === 'create') {
    if (match !== -1) throw new RequestError(409, '该 Skill 已存在，请使用修改操作')
    return validateSkills([...skills, { name, content: args.content, enabled: true, shared: false }])
  }
  if (match === -1) throw new RequestError(404, '找不到这个 Skill，请核对名称')
  return validateSkills(
    action === 'delete'
      ? skills.filter((_, index) => index !== match)
      : skills.map((skill, index) =>
          index === match ? { ...skill, name: args.newName ?? name, content: args.content } : skill,
        ),
  )
}
