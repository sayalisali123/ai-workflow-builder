import { gql } from "graphql-request"

export const GET_MY_ORGANIZATIONS = gql`
  query GetMyOrganizations {
    organizations {
      id
      name
      quota_allowed
      quota_used
    }
  }
`

export const GET_MY_WORKFLOWS = gql`
  query GetMyWorkflows($orgIds: [uuid!]!) {
    workflows(
      where: {
        org_id: {
          _in: $orgIds
        }
      }
      order_by: {
        created_at: desc
      }
    ) {
      id
      name
      description
      org_id
    }
  }
`