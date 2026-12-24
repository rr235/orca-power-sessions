// The control beside Sessions: which projects the list shows.
import { Box, env, List, ListItem, read, Toolbar } from 'orca'
import { Icon } from './icon'
import { projectsWithSessionsOnly, showProjects } from './state'

const OPTIONS = [
  { value: 'all', name: 'All projects' },
  { value: 'active', name: 'Active projects' }
] as const

/**
 * Two joined buttons, one per choice. The chosen one has a brighter icon on a tint of the theme's
 * main colour: a ListItem's own `current` fill is close to the background in some themes, so its
 * name says it is selected instead. They are pressable rows, like the Favourites star, because
 * Orca's icon buttons only take its own icons.
 */
export function ProjectFilter() {
  const shown = read(projectsWithSessionsOnly) ? 'active' : 'all'
  return (
    <Box border radius="md" shrink={false}>
      <Toolbar label="Projects to show" gap="none">
        {OPTIONS.map(({ value, name }) => {
          const selected = value === shown
          return (
            <Box key={value} radius="md" background={selected ? 'accent' : 'none'} shrink={false}>
              <List>
                <ListItem onPress={() => showProjects(value)}>
                  <Icon
                    src={`assets/icons/projects-${value}${selected ? '-selected' : ''}-${env.theme.colorScheme}.png`}
                    alt={selected ? `${name}, selected` : name}
                    px={14}
                  />
                </ListItem>
              </List>
            </Box>
          )
        })}
      </Toolbar>
    </Box>
  )
}
